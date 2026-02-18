/**
 * Google Calendar plugin types
 */

/** Plugin configuration */
export interface GoogleCalendarConfig {
  clientId: string
  clientSecret: string
  refreshToken: string
  defaultCalendarId: string
  timezone: string
}

/** OAuth2 token response from Google */
export interface TokenResponse {
  access_token: string
  expires_in: number
  token_type: string
  scope?: string
}

/** Cached token info */
export interface TokenInfo {
  accessToken: string
  expiresAt: number
}

/** search_events tool arguments */
export interface SearchEventsArgs {
  query: string
  timeRange?: string
  calendarId?: string
  maxResults?: number
}

/** list_calendars tool arguments */
export interface ListCalendarsArgs {
  // No required args
}

/** Google Calendar event date/time */
export interface EventDateTime {
  dateTime?: string
  date?: string
  timeZone?: string
}

/** Google Calendar event */
export interface CalendarEvent {
  id: string
  summary?: string
  description?: string
  location?: string
  start: EventDateTime
  end: EventDateTime
  status?: string
  htmlLink?: string
  created?: string
  updated?: string
}

/** Google Calendar events list response */
export interface EventsListResponse {
  items: CalendarEvent[]
  summary?: string
  nextPageToken?: string
}

/** Google Calendar list entry */
export interface CalendarListEntry {
  id: string
  summary: string
  description?: string
  primary?: boolean
  accessRole: string
  backgroundColor?: string
  timeZone?: string
}

/** Google Calendar list response */
export interface CalendarListResponse {
  items: CalendarListEntry[]
  nextPageToken?: string
}
