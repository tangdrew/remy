/**
 * Google Calendar plugin configuration
 */

import type { GoogleCalendarConfig } from './types.js'

const DEFAULTS = {
  defaultCalendarId: 'primary',
  timezone: 'America/Los_Angeles',
} as const

/**
 * Parse and merge Google Calendar config from raw input and environment variables.
 * Priority: explicit config > env vars > defaults.
 * Throws if required credentials are missing.
 */
export function parseGoogleCalendarConfig(raw?: unknown): GoogleCalendarConfig {
  const env = {
    clientId: process.env.GOOGLE_CALENDAR_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_CALENDAR_REFRESH_TOKEN,
  }

  const explicit = (raw && typeof raw === 'object' ? raw : {}) as Partial<GoogleCalendarConfig>

  const clientId = explicit.clientId ?? env.clientId
  const clientSecret = explicit.clientSecret ?? env.clientSecret
  const refreshToken = explicit.refreshToken ?? env.refreshToken

  if (!clientId) {
    throw new Error(
      'Google Calendar: missing client ID. Set GOOGLE_CALENDAR_CLIENT_ID env var or pass clientId in config.'
    )
  }
  if (!clientSecret) {
    throw new Error(
      'Google Calendar: missing client secret. Set GOOGLE_CALENDAR_CLIENT_SECRET env var or pass clientSecret in config.'
    )
  }
  if (!refreshToken) {
    throw new Error(
      'Google Calendar: missing refresh token. Run `bun scripts/google-calendar-auth.ts` to set up OAuth, then set GOOGLE_CALENDAR_REFRESH_TOKEN env var.'
    )
  }

  return {
    clientId,
    clientSecret,
    refreshToken,
    defaultCalendarId: explicit.defaultCalendarId ?? DEFAULTS.defaultCalendarId,
    timezone: explicit.timezone ?? DEFAULTS.timezone,
  }
}
