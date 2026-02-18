/**
 * Google Calendar OAuth2 token management
 */

import type { TokenInfo, TokenResponse } from './types.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'

/** Refresh token 60 seconds before actual expiry */
const EXPIRY_BUFFER_MS = 60_000

export class GoogleAuthManager {
  private clientId: string
  private clientSecret: string
  private refreshToken: string
  private cached: TokenInfo | null = null

  constructor(clientId: string, clientSecret: string, refreshToken: string) {
    this.clientId = clientId
    this.clientSecret = clientSecret
    this.refreshToken = refreshToken
  }

  /** Get a valid access token, refreshing if needed */
  async getAccessToken(): Promise<string> {
    if (this.cached && Date.now() < this.cached.expiresAt) {
      return this.cached.accessToken
    }

    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: this.refreshToken,
      grant_type: 'refresh_token',
    })

    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })

    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Token refresh failed (${res.status}): ${text}`)
    }

    const data = (await res.json()) as TokenResponse

    this.cached = {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000 - EXPIRY_BUFFER_MS,
    }

    return this.cached.accessToken
  }

  /** Clear cached token (e.g. after a 401 response) */
  invalidate(): void {
    this.cached = null
  }
}
