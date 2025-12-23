/**
 * Tests for Token Store
 *
 * Tests token storage, refresh, and error handling.
 */

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import type { StoredTokens, TokenStore } from './token-store'
import { createTokenProvider } from './token-store'

// Mock fetch for token refresh tests
const originalFetch = globalThis.fetch

describe('createTokenProvider', () => {
  let mockStore: TokenStore
  let storedTokens: StoredTokens | null

  beforeEach(() => {
    storedTokens = null
    mockStore = {
      getTokens: async () => storedTokens,
      setTokens: async (tokens) => {
        storedTokens = tokens
      },
      clearTokens: async () => {
        storedTokens = null
      },
    }
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  describe('getAccessToken', () => {
    it('returns access token when valid', async () => {
      storedTokens = {
        accessToken: 'valid-token',
        refreshToken: 'refresh-token',
        expiresAtMs: Date.now() + 60 * 60 * 1000, // 1 hour from now
      }

      const provider = createTokenProvider(mockStore, 'test-client-id')
      const token = await provider.getAccessToken()

      expect(token).toBe('valid-token')
    })

    it('throws when no tokens available', async () => {
      storedTokens = null

      const provider = createTokenProvider(mockStore, 'test-client-id')

      await expect(provider.getAccessToken()).rejects.toThrow('No tokens available')
    })

    it('refreshes token when expired', async () => {
      storedTokens = {
        accessToken: 'expired-token',
        refreshToken: 'refresh-token',
        expiresAtMs: Date.now() - 1000, // Expired
      }

      // Mock fetch for token refresh
      globalThis.fetch = mock(async () => {
        return new Response(
          JSON.stringify({
            access_token: 'new-token',
            refresh_token: 'new-refresh-token',
            expires_in: 3600,
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')
      const token = await provider.getAccessToken()

      expect(token).toBe('new-token')
      expect(storedTokens?.accessToken).toBe('new-token')
    })

    it('refreshes token when about to expire (5 min buffer)', async () => {
      storedTokens = {
        accessToken: 'almost-expired-token',
        refreshToken: 'refresh-token',
        expiresAtMs: Date.now() + 2 * 60 * 1000, // 2 minutes from now (within 5 min buffer)
      }

      globalThis.fetch = mock(async () => {
        return new Response(
          JSON.stringify({
            access_token: 'refreshed-token',
            refresh_token: 'new-refresh-token',
            expires_in: 3600,
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')
      const token = await provider.getAccessToken()

      expect(token).toBe('refreshed-token')
    })

    it('handles refresh failure by clearing tokens', async () => {
      storedTokens = {
        accessToken: 'expired-token',
        refreshToken: 'invalid-refresh-token',
        expiresAtMs: Date.now() - 1000,
      }

      globalThis.fetch = mock(async () => {
        return new Response('Unauthorized', { status: 401 })
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')

      await expect(provider.getAccessToken()).rejects.toThrow('Token refresh failed')
      expect(storedTokens).toBeNull()
    })

    it('uses single-flight pattern for concurrent refreshes', async () => {
      let fetchCount = 0
      storedTokens = {
        accessToken: 'expired-token',
        refreshToken: 'refresh-token',
        expiresAtMs: Date.now() - 1000,
      }

      globalThis.fetch = mock(async () => {
        fetchCount++
        await new Promise((resolve) => setTimeout(resolve, 50))
        return new Response(
          JSON.stringify({
            access_token: 'new-token',
            refresh_token: 'new-refresh-token',
            expires_in: 3600,
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')

      // Make concurrent requests
      const [token1, token2, token3] = await Promise.all([
        provider.getAccessToken(),
        provider.getAccessToken(),
        provider.getAccessToken(),
      ])

      // All should get the same token
      expect(token1).toBe('new-token')
      expect(token2).toBe('new-token')
      expect(token3).toBe('new-token')

      // But only one fetch should have happened
      expect(fetchCount).toBe(1)
    })

    it('preserves existing refresh token if not returned', async () => {
      storedTokens = {
        accessToken: 'expired-token',
        refreshToken: 'original-refresh-token',
        expiresAtMs: Date.now() - 1000,
      }

      globalThis.fetch = mock(async () => {
        return new Response(
          JSON.stringify({
            access_token: 'new-token',
            // No refresh_token in response
            expires_in: 3600,
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')
      await provider.getAccessToken()

      expect(storedTokens?.refreshToken).toBe('original-refresh-token')
    })
  })

  describe('onAuthError', () => {
    it('forces token refresh on auth error', async () => {
      storedTokens = {
        accessToken: 'current-token',
        refreshToken: 'refresh-token',
        expiresAtMs: Date.now() + 60 * 60 * 1000, // Valid token
      }

      globalThis.fetch = mock(async () => {
        return new Response(
          JSON.stringify({
            access_token: 'forced-refresh-token',
            refresh_token: 'new-refresh-token',
            expires_in: 3600,
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const provider = createTokenProvider(mockStore, 'test-client-id')

      // Trigger auth error
      await provider.onAuthError?.(new Error('401 Unauthorized'))

      // Token should be refreshed
      expect(storedTokens?.accessToken).toBe('forced-refresh-token')
    })
  })
})

describe('TokenStore interface', () => {
  it('getTokens returns null when empty', async () => {
    const store: TokenStore = {
      getTokens: async () => null,
      setTokens: async () => {},
      clearTokens: async () => {},
    }

    const tokens = await store.getTokens()
    expect(tokens).toBeNull()
  })

  it('setTokens stores tokens', async () => {
    let stored: StoredTokens | null = null

    const store: TokenStore = {
      getTokens: async () => stored,
      setTokens: async (tokens) => {
        stored = tokens
      },
      clearTokens: async () => {
        stored = null
      },
    }

    const tokens: StoredTokens = {
      accessToken: 'test-access',
      refreshToken: 'test-refresh',
      expiresAtMs: Date.now() + 3600000,
    }

    await store.setTokens(tokens)
    const retrieved = await store.getTokens()

    expect(retrieved).toEqual(tokens)
  })

  it('clearTokens removes tokens', async () => {
    let stored: StoredTokens | null = {
      accessToken: 'test',
      refreshToken: 'test',
      expiresAtMs: Date.now(),
    }

    const store: TokenStore = {
      getTokens: async () => stored,
      setTokens: async (tokens) => {
        stored = tokens
      },
      clearTokens: async () => {
        stored = null
      },
    }

    await store.clearTokens()
    const tokens = await store.getTokens()

    expect(tokens).toBeNull()
  })
})
