/**
 * Google Calendar Plugin
 *
 * Read-only access to Google Calendar events via search_events and list_calendars tools.
 */

import type { ToolDefinition, ToolError, ToolPlugin, ToolResult } from '@remy/core'
import { GoogleAuthManager } from './auth.js'
import { parseGoogleCalendarConfig } from './config.js'
import type {
  CalendarEvent,
  CalendarListResponse,
  EventsListResponse,
  GoogleCalendarConfig,
  ListCalendarsArgs,
  SearchEventsArgs,
} from './types.js'

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3'

export class GoogleCalendarPlugin implements ToolPlugin {
  namespace = 'google-calendar'

  private config: GoogleCalendarConfig | null = null
  private auth: GoogleAuthManager | null = null

  tools: ToolDefinition[] = [
    {
      name: 'search_events',
      description:
        'Search Google Calendar events by text query and date range. Use timeRange for shorthands like "today", "yesterday", "tomorrow", "7d", "30d", or pass ISO 8601 dates as "start/end" (e.g. "2025-01-01/2025-01-31").',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Text to search for in event summaries, descriptions, and locations',
          },
          timeRange: {
            type: 'string',
            description:
              'Time range shorthand: "today", "yesterday", "tomorrow", "7d", "30d", or ISO "start/end"',
          },
          calendarId: {
            type: 'string',
            description: 'Calendar ID to search (defaults to configured default)',
          },
          maxResults: {
            type: 'number',
            description: 'Maximum number of events to return (default 25)',
          },
        },
        required: ['query'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'list_calendars',
      description: 'List all accessible Google Calendars with their IDs and metadata.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
  ]

  async init(config: unknown): Promise<void> {
    this.config = parseGoogleCalendarConfig(config)
    this.auth = new GoogleAuthManager(
      this.config.clientId,
      this.config.clientSecret,
      this.config.refreshToken
    )
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.config || !this.auth) {
      throw this.createError('Plugin not initialized. Call init() first.', 'NOT_INITIALIZED')
    }

    switch (toolName) {
      case 'search_events':
        return this.searchEvents(args as SearchEventsArgs)
      case 'list_calendars':
        return this.listCalendars()
      default:
        throw this.createError(`Unknown tool: ${toolName}`, 'UNKNOWN_TOOL')
    }
  }

  async destroy(): Promise<void> {
    this.auth?.invalidate()
    this.auth = null
    this.config = null
  }

  // --- Private methods ---

  private async searchEvents(args: SearchEventsArgs): Promise<ToolResult> {
    const calendarId = encodeURIComponent(args.calendarId ?? this.config!.defaultCalendarId)
    const params = new URLSearchParams({
      q: args.query,
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: String(args.maxResults ?? 25),
    })

    if (args.timeRange) {
      const { timeMin, timeMax } = this.resolveTimeRange(args.timeRange)
      params.set('timeMin', timeMin)
      params.set('timeMax', timeMax)
    }

    const url = `${CALENDAR_API_BASE}/calendars/${calendarId}/events?${params.toString()}`
    const data = (await this.apiGet(url)) as EventsListResponse

    const events = (data.items ?? []).map((e: CalendarEvent) => ({
      id: e.id,
      summary: e.summary ?? '(no title)',
      start: e.start?.dateTime ?? e.start?.date ?? '',
      end: e.end?.dateTime ?? e.end?.date ?? '',
      location: e.location,
      description: e.description,
      status: e.status,
      link: e.htmlLink,
    }))

    return {
      calendar: data.summary,
      count: events.length,
      events,
    }
  }

  private async listCalendars(): Promise<ToolResult> {
    const url = `${CALENDAR_API_BASE}/users/me/calendarList`
    const data = (await this.apiGet(url)) as CalendarListResponse

    const calendars = (data.items ?? []).map((c) => ({
      id: c.id,
      name: c.summary,
      description: c.description,
      primary: c.primary ?? false,
      accessRole: c.accessRole,
      timeZone: c.timeZone,
    }))

    return {
      count: calendars.length,
      calendars,
    }
  }

  /** Authenticated GET with single retry on 401 */
  private async apiGet(url: string): Promise<unknown> {
    const attempt = async (): Promise<Response> => {
      const token = await this.auth!.getAccessToken()
      return fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      })
    }

    let res = await attempt()

    // Retry once on 401 (token may have been revoked/expired)
    if (res.status === 401) {
      this.auth!.invalidate()
      res = await attempt()
    }

    if (!res.ok) {
      const text = await res.text()
      throw this.createError(`Google Calendar API error (${res.status}): ${text}`, `HTTP_${res.status}`)
    }

    return res.json()
  }

  /** Resolve time range shorthands to RFC3339 timeMin/timeMax */
  resolveTimeRange(range: string): { timeMin: string; timeMax: string } {
    const tz = this.config?.timezone ?? 'America/Los_Angeles'

    // Get current date in the configured timezone
    const now = new Date()
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const todayStr = formatter.format(now) // "YYYY-MM-DD"

    const makeDay = (dateStr: string) => {
      // Build RFC3339 timestamps at start/end of day in the configured timezone
      const offsetStr = this.getTzOffset(new Date(`${dateStr}T12:00:00`), tz)
      return {
        start: `${dateStr}T00:00:00${offsetStr}`,
        end: `${dateStr}T23:59:59${offsetStr}`,
      }
    }

    const addDays = (dateStr: string, days: number): string => {
      const d = new Date(`${dateStr}T12:00:00`)
      d.setDate(d.getDate() + days)
      return d.toISOString().slice(0, 10)
    }

    switch (range) {
      case 'today': {
        const day = makeDay(todayStr)
        return { timeMin: day.start, timeMax: day.end }
      }
      case 'yesterday': {
        const day = makeDay(addDays(todayStr, -1))
        return { timeMin: day.start, timeMax: day.end }
      }
      case 'tomorrow': {
        const day = makeDay(addDays(todayStr, 1))
        return { timeMin: day.start, timeMax: day.end }
      }
      default: {
        // "Nd" shorthand (e.g. "7d", "30d") - searches PAST N days
        const daysMatch = range.match(/^(\d+)d$/)
        if (daysMatch) {
          const days = parseInt(daysMatch[1], 10)
          const startDay = makeDay(addDays(todayStr, -days))
          const endDay = makeDay(todayStr)
          return { timeMin: startDay.start, timeMax: endDay.end }
        }

        // ISO range "start/end"
        if (range.includes('/')) {
          const [startStr, endStr] = range.split('/')
          // If they look like date-only (YYYY-MM-DD), expand to full day
          if (startStr.length === 10 && endStr.length === 10) {
            const startDay = makeDay(startStr)
            const endDay = makeDay(endStr)
            return { timeMin: startDay.start, timeMax: endDay.end }
          }
          // Assume already RFC3339
          return { timeMin: startStr, timeMax: endStr }
        }

        // Passthrough: assume it's a valid RFC3339 timestamp (use as timeMin, no timeMax)
        return { timeMin: range, timeMax: '' }
      }
    }
  }

  /** Get timezone offset string like "-08:00" for a date in a given timezone */
  private getTzOffset(date: Date, tz: string): string {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'longOffset',
    })
    const parts = formatter.formatToParts(date)
    const tzPart = parts.find((p) => p.type === 'timeZoneName')
    if (tzPart) {
      // Format: "GMT-08:00" or "GMT+05:30" or "GMT" (for UTC)
      const offset = tzPart.value.replace('GMT', '')
      return offset || '+00:00'
    }
    return '+00:00'
  }

  private createError(message: string, code: string): Error {
    const err = new Error(message)
      ; (err as Error & { code: string }).code = code
    return err
  }
}

/** Factory function for creating plugin instance */
export function createGoogleCalendarPlugin(): ToolPlugin {
  return new GoogleCalendarPlugin()
}

export type { GoogleCalendarConfig } from './types.js'
export default createGoogleCalendarPlugin
