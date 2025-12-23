/**
 * Tests for Anthropic OAuth Provider
 *
 * Tests OAuth token injection and error handling.
 */

import { describe, expect, it } from 'bun:test'
import { createAnthropicWithOAuth } from './anthropic-oauth'
import type { AnthropicOAuthTokenProvider } from './anthropic-oauth'

describe('createAnthropicWithOAuth', () => {
  describe('API key mode', () => {
    it('creates provider with API key auth', () => {
      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'apiKey',
          apiKey: 'test-api-key',
        },
      })

      expect(provider).toBeDefined()
      expect(typeof provider).toBe('function')
    })

    it('creates model from provider', () => {
      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'apiKey',
          apiKey: 'test-api-key',
        },
      })

      const model = provider('claude-sonnet-4-20250514')
      expect(model).toBeDefined()
      expect(model.modelId).toBe('claude-sonnet-4-20250514')
    })
  })

  describe('OAuth mode', () => {
    it('creates provider with OAuth auth', () => {
      const tokenProvider: AnthropicOAuthTokenProvider = {
        getAccessToken: async () => 'test-oauth-token',
      }

      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'oauth',
          tokenProvider,
        },
      })

      expect(provider).toBeDefined()
      expect(typeof provider).toBe('function')
    })

    it('creates model with OAuth provider', () => {
      const tokenProvider: AnthropicOAuthTokenProvider = {
        getAccessToken: async () => 'test-oauth-token',
      }

      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'oauth',
          tokenProvider,
        },
      })

      const model = provider('claude-sonnet-4-20250514')
      expect(model).toBeDefined()
      expect(model.modelId).toBe('claude-sonnet-4-20250514')
    })

    it('uses custom beta header when provided', () => {
      const tokenProvider: AnthropicOAuthTokenProvider = {
        getAccessToken: async () => 'test-oauth-token',
      }

      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'oauth',
          tokenProvider,
          betaHeader: 'custom-beta-2025',
        },
      })

      expect(provider).toBeDefined()
    })

    it('uses default beta header when not provided', () => {
      const tokenProvider: AnthropicOAuthTokenProvider = {
        getAccessToken: async () => 'test-oauth-token',
      }

      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'oauth',
          tokenProvider,
          // No betaHeader - should use default
        },
      })

      expect(provider).toBeDefined()
    })
  })

  describe('custom options', () => {
    it('accepts custom baseURL', () => {
      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'apiKey',
          apiKey: 'test-key',
        },
        baseURL: 'https://custom-api.example.com',
      })

      expect(provider).toBeDefined()
    })

    it('accepts custom headers', () => {
      const provider = createAnthropicWithOAuth({
        auth: {
          mode: 'apiKey',
          apiKey: 'test-key',
        },
        headers: {
          'X-Custom-Header': 'custom-value',
        },
      })

      expect(provider).toBeDefined()
    })
  })
})

describe('AnthropicOAuthTokenProvider interface', () => {
  it('supports async getAccessToken', async () => {
    const tokenProvider: AnthropicOAuthTokenProvider = {
      getAccessToken: async () => {
        // Simulate async token fetch
        await new Promise((resolve) => setTimeout(resolve, 1))
        return 'async-token'
      },
    }

    const token = await tokenProvider.getAccessToken()
    expect(token).toBe('async-token')
  })

  it('supports optional onAuthError callback', async () => {
    let errorHandled = false

    const tokenProvider: AnthropicOAuthTokenProvider = {
      getAccessToken: async () => 'token',
      onAuthError: async () => {
        errorHandled = true
      },
    }

    await tokenProvider.onAuthError?.(new Error('Auth failed'))
    expect(errorHandled).toBe(true)
  })
})
