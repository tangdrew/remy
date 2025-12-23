import { createAnthropic as createBaseAnthropic } from '@ai-sdk/anthropic'

/**
 * OAuth token provider interface for Claude Max subscriptions
 */
export interface AnthropicOAuthTokenProvider {
  /**
   * Returns a currently valid Bearer token.
   * Implementation should refresh internally if expired.
   */
  getAccessToken(): Promise<string>

  /**
   * Optional: Called on auth failure to trigger refresh/retry
   */
  onAuthError?(err: unknown): Promise<void>
}

/**
 * Auth configuration for Anthropic provider
 */
export type AnthropicAuth =
  | { mode: 'apiKey'; apiKey: string }
  | {
      mode: 'oauth'
      tokenProvider: AnthropicOAuthTokenProvider
      betaHeader?: string // default: 'oauth-2025-04-20'
    }

export interface CreateAnthropicOAuthOptions {
  auth: AnthropicAuth
  baseURL?: string
  headers?: Record<string, string>
}

/**
 * Creates an Anthropic provider with OAuth support for Claude Max subscriptions
 */
export function createAnthropicWithOAuth(options: CreateAnthropicOAuthOptions) {
  const { auth, baseURL, headers: customHeaders } = options

  if (auth.mode === 'apiKey') {
    // Standard API key mode - use base provider
    return createBaseAnthropic({
      apiKey: auth.apiKey,
      baseURL,
      headers: customHeaders,
    })
  }

  // OAuth mode - custom fetch to inject Bearer token
  const betaHeader = auth.betaHeader ?? 'oauth-2025-04-20'

  // Custom fetch function to inject OAuth Bearer token
  const customFetch = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1]
  ) => {
    const token = await auth.tokenProvider.getAccessToken()

    const headers = new Headers(init?.headers)

    // Set OAuth headers
    headers.set('Authorization', `Bearer ${token}`)
    headers.set('anthropic-beta', betaHeader)

    // Remove API key header (AI SDK sets this by default)
    headers.delete('x-api-key')

    const response = await fetch(input, { ...init, headers })

    // Handle auth failures with retry
    if ((response.status === 401 || response.status === 403) && auth.tokenProvider.onAuthError) {
      await auth.tokenProvider.onAuthError(new Error(`Auth failed: ${response.status}`))

      // Retry once with fresh token
      const freshToken = await auth.tokenProvider.getAccessToken()
      headers.set('Authorization', `Bearer ${freshToken}`)

      return fetch(input, { ...init, headers })
    }

    return response
  }

  return createBaseAnthropic({
    apiKey: '', // Empty - we'll use Bearer token instead
    baseURL,
    headers: customHeaders,
    // Cast to handle Bun's extended fetch type with preconnect
    fetch: customFetch as typeof globalThis.fetch,
  })
}
