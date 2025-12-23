import type { AnthropicOAuthTokenProvider } from './anthropic-oauth'

export interface StoredTokens {
  accessToken: string
  refreshToken: string
  expiresAtMs: number
}

export interface TokenStore {
  getTokens(): Promise<StoredTokens | null>
  setTokens(tokens: StoredTokens): Promise<void>
  clearTokens(): Promise<void>
}

/**
 * OAuth endpoints for token exchange/refresh
 */
const ANTHROPIC_TOKEN_URL = 'https://console.anthropic.com/v1/oauth/token'

/**
 * Creates a token provider from a token store
 * Handles automatic refresh when tokens expire
 */
export function createTokenProvider(
  store: TokenStore,
  clientId: string
): AnthropicOAuthTokenProvider {
  let refreshPromise: Promise<string> | null = null

  async function refreshTokens(): Promise<string> {
    const tokens = await store.getTokens()
    if (!tokens?.refreshToken) {
      throw new Error('No refresh token available - user must re-authenticate')
    }

    const response = await fetch(ANTHROPIC_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
        client_id: clientId,
      }),
    })

    if (!response.ok) {
      await store.clearTokens()
      throw new Error(`Token refresh failed: ${response.status}`)
    }

    const data = (await response.json()) as {
      access_token: string
      refresh_token?: string
      expires_in: number
    }
    const newTokens: StoredTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? tokens.refreshToken,
      expiresAtMs: Date.now() + data.expires_in * 1000,
    }

    await store.setTokens(newTokens)
    return newTokens.accessToken
  }

  return {
    async getAccessToken(): Promise<string> {
      const tokens = await store.getTokens()

      if (!tokens) {
        throw new Error('No tokens available - user must authenticate')
      }

      // Check if token is expired or about to expire (5 min buffer)
      const expiresInMs = tokens.expiresAtMs - Date.now()
      if (expiresInMs < 5 * 60 * 1000) {
        // Refresh needed - ensure single-flight
        if (!refreshPromise) {
          refreshPromise = refreshTokens().finally(() => {
            refreshPromise = null
          })
        }
        return refreshPromise
      }

      return tokens.accessToken
    },

    async onAuthError(): Promise<void> {
      // Force refresh on auth error
      refreshPromise = refreshTokens().finally(() => {
        refreshPromise = null
      })
      await refreshPromise
    },
  }
}
