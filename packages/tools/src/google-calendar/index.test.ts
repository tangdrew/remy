import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { GoogleCalendarPlugin } from './index.js'

const VALID_CONFIG = {
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
  refreshToken: 'test-refresh-token',
  defaultCalendarId: 'primary',
  timezone: 'America/Los_Angeles',
}

const TOKEN_RESPONSE = {
  access_token: 'mock-access-token',
  expires_in: 3600,
  token_type: 'Bearer',
}

function mockFetchResponses(...responses: Array<{ status: number; body: unknown }>) {
  const calls: Array<{ url: string; options?: RequestInit }> = []
  let callIndex = 0

  const mockFn = mock((url: string | URL | Request, options?: RequestInit) => {
    calls.push({ url: url.toString(), options })
    const response = responses[callIndex] ?? responses[responses.length - 1]
    callIndex++
    return Promise.resolve(
      new Response(JSON.stringify(response.body), {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      })
    )
  })

  globalThis.fetch = mockFn as unknown as typeof fetch
  return { mockFn, calls }
}

describe('GoogleCalendarPlugin', () => {
  const originalFetch = globalThis.fetch
  const originalEnv = { ...process.env }

  afterEach(() => {
    globalThis.fetch = originalFetch
    // Restore env
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('GOOGLE_CALENDAR_')) {
        delete process.env[key]
      }
    }
    Object.assign(process.env, originalEnv)
  })

  describe('metadata', () => {
    test('has correct namespace', () => {
      const plugin = new GoogleCalendarPlugin()
      expect(plugin.namespace).toBe('google-calendar')
    })

    test('exposes two tools', () => {
      const plugin = new GoogleCalendarPlugin()
      expect(plugin.tools).toHaveLength(2)
      expect(plugin.tools.map((t) => t.name)).toEqual(['search_events', 'list_calendars'])
    })

    test('tools have read-only and idempotent annotations', () => {
      const plugin = new GoogleCalendarPlugin()
      for (const tool of plugin.tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true)
        expect(tool.annotations?.idempotentHint).toBe(true)
      }
    })
  })

  describe('config validation', () => {
    test('throws when client ID is missing', async () => {
      const plugin = new GoogleCalendarPlugin()
      await expect(
        plugin.init({ clientSecret: 'x', refreshToken: 'x' })
      ).rejects.toThrow('missing client ID')
    })

    test('throws when client secret is missing', async () => {
      const plugin = new GoogleCalendarPlugin()
      await expect(
        plugin.init({ clientId: 'x', refreshToken: 'x' })
      ).rejects.toThrow('missing client secret')
    })

    test('throws when refresh token is missing', async () => {
      const plugin = new GoogleCalendarPlugin()
      await expect(
        plugin.init({ clientId: 'x', clientSecret: 'x' })
      ).rejects.toThrow('missing refresh token')
    })

    test('reads credentials from env vars', async () => {
      process.env.GOOGLE_CALENDAR_CLIENT_ID = 'env-id'
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET = 'env-secret'
      process.env.GOOGLE_CALENDAR_REFRESH_TOKEN = 'env-token'

      const plugin = new GoogleCalendarPlugin()
      // Should not throw - env vars provide credentials
      mockFetchResponses({ status: 200, body: TOKEN_RESPONSE })
      await plugin.init({})
    })

    test('explicit config overrides env vars', async () => {
      process.env.GOOGLE_CALENDAR_CLIENT_ID = 'env-id'
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET = 'env-secret'
      process.env.GOOGLE_CALENDAR_REFRESH_TOKEN = 'env-token'

      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('list_calendars', {})

      // Token refresh call should use explicit config values
      const tokenCall = calls[0]
      expect(tokenCall.url).toContain('oauth2.googleapis.com/token')
      const body = tokenCall.options?.body as string
      expect(body).toContain('test-client-id')
      expect(body).toContain('test-client-secret')
    })
  })

  describe('token refresh', () => {
    test('fetches token on first API call', async () => {
      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('list_calendars', {})

      expect(calls).toHaveLength(2)
      expect(calls[0].url).toContain('oauth2.googleapis.com/token')
    })

    test('caches token for subsequent calls', async () => {
      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [] } },
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('list_calendars', {})
      await plugin.execute('list_calendars', {})

      // Only one token refresh, two API calls
      const tokenCalls = calls.filter((c) => c.url.includes('oauth2.googleapis.com'))
      const apiCalls = calls.filter((c) => c.url.includes('googleapis.com/calendar'))
      expect(tokenCalls).toHaveLength(1)
      expect(apiCalls).toHaveLength(2)
    })
  })

  describe('search_events', () => {
    test('sends correct query params', async () => {
      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [], summary: 'Test Calendar' } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('search_events', { query: 'Golfzon' })

      const apiCall = calls.find((c) => c.url.includes('/calendar/'))!
      const url = new URL(apiCall.url)
      expect(url.searchParams.get('q')).toBe('Golfzon')
      expect(url.searchParams.get('singleEvents')).toBe('true')
      expect(url.searchParams.get('orderBy')).toBe('startTime')
      expect(url.searchParams.get('maxResults')).toBe('25')
    })

    test('includes time range when specified', async () => {
      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('search_events', { query: 'test', timeRange: 'today' })

      const apiCall = calls.find((c) => c.url.includes('/calendar/'))!
      const url = new URL(apiCall.url)
      expect(url.searchParams.get('timeMin')).toBeTruthy()
      expect(url.searchParams.get('timeMax')).toBeTruthy()
    })

    test('uses custom calendar ID when provided', async () => {
      const { calls } = mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.execute('search_events', {
        query: 'test',
        calendarId: 'custom@group.calendar.google.com',
      })

      const apiCall = calls.find((c) => c.url.includes('/calendar/'))!
      expect(apiCall.url).toContain(encodeURIComponent('custom@group.calendar.google.com'))
    })

    test('formats events in response', async () => {
      const mockEvents = {
        items: [
          {
            id: 'evt1',
            summary: 'Golfzon Session',
            start: { dateTime: '2025-01-15T10:00:00-08:00' },
            end: { dateTime: '2025-01-15T11:00:00-08:00' },
            location: 'Golfzon Park',
            status: 'confirmed',
            htmlLink: 'https://calendar.google.com/event/evt1',
          },
        ],
        summary: 'My Calendar',
      }

      mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: mockEvents }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      const result = await plugin.execute('search_events', { query: 'Golfzon' })

      expect(result.count).toBe(1)
      expect(result.calendar).toBe('My Calendar')
      const events = result.events as Array<Record<string, unknown>>
      expect(events[0].summary).toBe('Golfzon Session')
      expect(events[0].location).toBe('Golfzon Park')
      expect(events[0].start).toBe('2025-01-15T10:00:00-08:00')
    })
  })

  describe('list_calendars', () => {
    test('returns formatted calendar list', async () => {
      const mockCalendars = {
        items: [
          {
            id: 'primary@gmail.com',
            summary: 'Primary Calendar',
            primary: true,
            accessRole: 'owner',
            timeZone: 'America/Los_Angeles',
          },
          {
            id: 'work@group.calendar.google.com',
            summary: 'Work',
            accessRole: 'reader',
            timeZone: 'America/New_York',
          },
        ],
      }

      mockFetchResponses(
        { status: 200, body: TOKEN_RESPONSE },
        { status: 200, body: mockCalendars }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      const result = await plugin.execute('list_calendars', {})

      expect(result.count).toBe(2)
      const calendars = result.calendars as Array<Record<string, unknown>>
      expect(calendars[0].name).toBe('Primary Calendar')
      expect(calendars[0].primary).toBe(true)
      expect(calendars[1].name).toBe('Work')
      expect(calendars[1].primary).toBe(false)
    })
  })

  describe('401 retry', () => {
    test('retries once on 401 with fresh token', async () => {
      const { calls } = mockFetchResponses(
        // First token
        { status: 200, body: TOKEN_RESPONSE },
        // First API call -> 401
        { status: 401, body: { error: { message: 'Invalid token' } } },
        // Second token (after invalidate)
        { status: 200, body: { ...TOKEN_RESPONSE, access_token: 'new-token' } },
        // Second API call -> success
        { status: 200, body: { items: [] } }
      )

      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      const result = await plugin.execute('list_calendars', {})

      expect(result.count).toBe(0)
      // Should have: token, API 401, token refresh, API success
      const tokenCalls = calls.filter((c) => c.url.includes('oauth2.googleapis.com'))
      expect(tokenCalls).toHaveLength(2)
    })
  })

  describe('resolveTimeRange', () => {
    let plugin: GoogleCalendarPlugin

    beforeEach(async () => {
      mockFetchResponses({ status: 200, body: TOKEN_RESPONSE })
      plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
    })

    test('resolves "today" to current day boundaries', () => {
      const { timeMin, timeMax } = plugin.resolveTimeRange('today')
      expect(timeMin).toContain('T00:00:00')
      expect(timeMax).toContain('T23:59:59')
      // Both should be the same date
      expect(timeMin.slice(0, 10)).toBe(timeMax.slice(0, 10))
    })

    test('resolves "yesterday" to previous day', () => {
      const { timeMin, timeMax } = plugin.resolveTimeRange('yesterday')
      const { timeMin: todayMin } = plugin.resolveTimeRange('today')
      // Yesterday's date should be before today's date
      expect(timeMin.slice(0, 10)).not.toBe(todayMin.slice(0, 10))
      expect(timeMin).toContain('T00:00:00')
      expect(timeMax).toContain('T23:59:59')
    })

    test('resolves "tomorrow" to next day', () => {
      const { timeMin, timeMax } = plugin.resolveTimeRange('tomorrow')
      const { timeMin: todayMin } = plugin.resolveTimeRange('today')
      expect(timeMin.slice(0, 10)).not.toBe(todayMin.slice(0, 10))
      expect(timeMin).toContain('T00:00:00')
    })

    test('resolves "7d" shorthand', () => {
      const { timeMin, timeMax } = plugin.resolveTimeRange('7d')
      expect(timeMin).toContain('T00:00:00')
      expect(timeMax).toContain('T23:59:59')
      // End date should be 7 days after start date
      const startDate = timeMin.slice(0, 10)
      const endDate = timeMax.slice(0, 10)
      const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime()
      expect(Math.round(diffMs / (1000 * 60 * 60 * 24))).toBe(7)
    })

    test('resolves ISO date range "start/end"', () => {
      const { timeMin, timeMax } = plugin.resolveTimeRange('2025-01-01/2025-01-31')
      expect(timeMin).toContain('2025-01-01T00:00:00')
      expect(timeMax).toContain('2025-01-31T23:59:59')
    })

    test('passes through RFC3339 timestamps in range', () => {
      const start = '2025-01-01T10:00:00-08:00'
      const end = '2025-01-31T18:00:00-08:00'
      const { timeMin, timeMax } = plugin.resolveTimeRange(`${start}/${end}`)
      expect(timeMin).toBe(start)
      expect(timeMax).toBe(end)
    })
  })

  describe('error handling', () => {
    test('throws when executing before init', async () => {
      const plugin = new GoogleCalendarPlugin()
      await expect(plugin.execute('list_calendars', {})).rejects.toMatchObject({
        code: 'NOT_INITIALIZED',
      })
    })

    test('throws on unknown tool name', async () => {
      mockFetchResponses({ status: 200, body: TOKEN_RESPONSE })
      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await expect(plugin.execute('unknown_tool', {})).rejects.toMatchObject({
        code: 'UNKNOWN_TOOL',
      })
    })
  })

  describe('destroy', () => {
    test('clears state on destroy', async () => {
      mockFetchResponses({ status: 200, body: TOKEN_RESPONSE })
      const plugin = new GoogleCalendarPlugin()
      await plugin.init(VALID_CONFIG)
      await plugin.destroy()

      await expect(plugin.execute('list_calendars', {})).rejects.toMatchObject({
        code: 'NOT_INITIALIZED',
      })
    })
  })
})
