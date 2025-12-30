/**
 * OAuth flow implementation for Anthropic authentication
 *
 * Implements PKCE-based OAuth flow for Claude Max and Console authentication.
 * Reference: https://github.com/sst/opencode-anthropic-auth
 */

/**
 * OAuth configuration constants
 */
export const OAUTH_CONFIG = {
  CLIENT_ID: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
  TOKEN_URL: 'https://console.anthropic.com/v1/oauth/token',
  REDIRECT_URI: 'https://console.anthropic.com/oauth/code/callback',
  SCOPES: 'org:create_api_key user:profile user:inference',
  MAX_AUTH_URL: 'https://claude.ai/oauth/authorize',
  CONSOLE_AUTH_URL: 'https://console.anthropic.com/oauth/authorize',
} as const

/**
 * OAuth tokens returned from token exchange
 */
export interface OAuthTokens {
  accessToken: string
  refreshToken: string
  expiresAtMs: number
}

/**
 * PKCE (Proof Key for Code Exchange) pair
 */
export interface PKCEPair {
  verifier: string
  challenge: string
}

/**
 * Generate PKCE verifier and challenge
 *
 * Creates a cryptographically secure random verifier and computes
 * the SHA-256 challenge using base64url encoding.
 *
 * @returns Promise resolving to PKCE pair
 */
export async function generatePKCE(): Promise<PKCEPair> {
  // Generate 32 random bytes for the verifier
  const array = new Uint8Array(32)
  crypto.getRandomValues(array)

  // Convert to base64url (43 characters for 32 bytes)
  const base64 = btoa(String.fromCharCode.apply(null, Array.from(array)))
  const verifier = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')

  // Compute SHA-256 hash of the verifier
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = new Uint8Array(hashBuffer)

  // Convert hash to base64url
  const hashBase64 = btoa(String.fromCharCode.apply(null, Array.from(hashArray)))
  const challenge = hashBase64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')

  return {
    verifier,
    challenge,
  }
}

/**
 * Build authorization URL for OAuth flow
 *
 * @param options - Authorization options
 * @param options.mode - Authentication mode ("max" for Claude Max, "console" for API Console)
 * @param options.pkceChallenge - PKCE challenge from generatePKCE()
 * @param options.state - State parameter (typically the PKCE verifier for verification)
 * @returns Authorization URL to redirect user to
 */
export function buildAuthorizationURL(options: {
  mode: 'max' | 'console'
  pkceChallenge: string
  state: string
}): string {
  const { mode, pkceChallenge, state } = options

  const baseUrl = mode === 'max' ? OAUTH_CONFIG.MAX_AUTH_URL : OAUTH_CONFIG.CONSOLE_AUTH_URL

  const url = new URL(baseUrl)
  url.searchParams.set('code', 'true')
  url.searchParams.set('client_id', OAUTH_CONFIG.CLIENT_ID)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', OAUTH_CONFIG.REDIRECT_URI)
  url.searchParams.set('scope', OAUTH_CONFIG.SCOPES)
  url.searchParams.set('code_challenge', pkceChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', state)

  return url.toString()
}

/**
 * Exchange authorization code for OAuth tokens
 *
 * @param options - Exchange options
 * @param options.code - Authorization code from OAuth callback (may include #state fragment)
 * @param options.verifier - PKCE verifier used to generate the challenge
 * @returns Promise resolving to OAuth tokens or error result
 * @throws Error if code or verifier is empty, or if exchange fails
 */
export async function exchangeCode(options: {
  code: string
  verifier: string
}): Promise<OAuthTokens> {
  const { code, verifier } = options

  if (!code) {
    throw new Error('Authorization code is required')
  }

  if (!verifier) {
    throw new Error('PKCE verifier is required')
  }

  // Split code#state format (some OAuth flows return it this way)
  const parts = code.split('#')
  const authCode = parts[0]
  const state = parts[1]

  const response = await fetch(OAUTH_CONFIG.TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code: authCode,
      ...(state && { state }),
      grant_type: 'authorization_code',
      client_id: OAUTH_CONFIG.CLIENT_ID,
      redirect_uri: OAUTH_CONFIG.REDIRECT_URI,
      code_verifier: verifier,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error')
    throw new Error(
      `Token exchange failed: ${response.status} ${response.statusText} - ${errorText}`
    )
  }

  const data = (await response.json()) as {
    access_token: string
    refresh_token: string
    expires_in: number
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAtMs: Date.now() + data.expires_in * 1000,
  }
}

/**
 * Refresh expired OAuth tokens
 *
 * @param refreshToken - Refresh token from previous token exchange
 * @returns Promise resolving to new OAuth tokens
 * @throws Error if refresh token is empty or refresh fails
 */
export async function refreshTokens(refreshToken: string): Promise<OAuthTokens> {
  if (!refreshToken) {
    throw new Error('Refresh token is required')
  }

  const response = await fetch(OAUTH_CONFIG.TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: OAUTH_CONFIG.CLIENT_ID,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown error')
    throw new Error(
      `Token refresh failed: ${response.status} ${response.statusText} - ${errorText}`
    )
  }

  const data = (await response.json()) as {
    access_token: string
    refresh_token?: string
    expires_in: number
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken, // Some providers don't return new refresh token
    expiresAtMs: Date.now() + data.expires_in * 1000,
  }
}
