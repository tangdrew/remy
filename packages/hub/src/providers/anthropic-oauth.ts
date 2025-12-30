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

  // Required beta headers for OAuth
  const requiredBetas = [
    'oauth-2025-04-20',
    'claude-code-20250219',
    'interleaved-thinking-2025-05-14',
    'fine-grained-tool-streaming-2025-05-14',
  ]

  // Extract any beta headers from custom headers for merging
  const customBetas = customHeaders?.['anthropic-beta']
  const customBetasList = customBetas ? customBetas.split(',').map((b) => b.trim()) : []

  // Custom fetch function to inject OAuth Bearer token
  const customFetch = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1]
  ) => {
    const token = await auth.tokenProvider.getAccessToken()

    const headers = new Headers(init?.headers)

    // Merge beta headers: required OAuth betas + custom betas + any incoming betas
    const incomingBetas = headers.get('anthropic-beta')
    const incomingBetasList = incomingBetas ? incomingBetas.split(',').map((b) => b.trim()) : []

    const mergedBetas = [
      ...new Set([...requiredBetas, ...customBetasList, ...incomingBetasList]),
    ].join(',')

    // Set OAuth headers
    headers.set('Authorization', `Bearer ${token}`)
    headers.set('anthropic-beta', mergedBetas)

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
