/**
 * Tests for OAuth flow functions
 *
 * Tests PKCE generation, auth URL building, and token exchange.
 */

import crypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { buildAuthorizationURL, exchangeCode, generatePKCE, refreshTokens } from './oauth'

// Save original fetch to restore after tests
const originalFetch = globalThis.fetch

describe('generatePKCE', () => {
  it('generates verifier and challenge', async () => {
    const pkce = await generatePKCE()

    expect(pkce.verifier).toBeDefined()
    expect(pkce.challenge).toBeDefined()
    expect(typeof pkce.verifier).toBe('string')
    expect(typeof pkce.challenge).toBe('string')
  })

  it('generates cryptographically secure verifier (43+ chars)', async () => {
    const pkce = await generatePKCE()

    // PKCE spec requires 43-128 characters
    expect(pkce.verifier.length).toBeGreaterThanOrEqual(43)
    expect(pkce.verifier.length).toBeLessThanOrEqual(128)
  })

  it('generates different verifiers each time', async () => {
    const pkce1 = await generatePKCE()
    const pkce2 = await generatePKCE()

    expect(pkce1.verifier).not.toBe(pkce2.verifier)
    expect(pkce1.challenge).not.toBe(pkce2.challenge)
  })

  it('uses base64url encoding (no +/= chars)', async () => {
    const pkce = await generatePKCE()

    // base64url should not contain +, /, or =
    expect(pkce.verifier).not.toMatch(/[+/=]/)
    expect(pkce.challenge).not.toMatch(/[+/=]/)
  })

  it('generates SHA-256 challenge from verifier', async () => {
    const pkce = await generatePKCE()

    // Verify we can compute the same challenge from the verifier
    const hash = crypto.createHash('sha256').update(pkce.verifier).digest('base64')
    const expectedChallenge = hash.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')

    expect(pkce.challenge).toBe(expectedChallenge)
  })
})

describe('buildAuthorizationURL', () => {
  it('builds URL for Claude Max mode', () => {
    const url = buildAuthorizationURL({
      mode: 'max',
      pkceChallenge: 'test-challenge',
      state: 'test-state',
    })

    expect(url).toContain('https://claude.ai/oauth/authorize')
    expect(url).toContain('code_challenge=test-challenge')
    expect(url).toContain('code_challenge_method=S256')
    expect(url).toContain('state=test-state')
  })

  it('builds URL for Console mode', () => {
    const url = buildAuthorizationURL({
      mode: 'console',
      pkceChallenge: 'test-challenge',
      state: 'test-state',
    })

    expect(url).toContain('https://console.anthropic.com/oauth/authorize')
    expect(url).toContain('code_challenge=test-challenge')
  })

  it('includes required OAuth parameters', () => {
    const url = buildAuthorizationURL({
      mode: 'max',
      pkceChallenge: 'test-challenge',
      state: 'test-state',
    })

    expect(url).toContain('client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e')
    expect(url).toContain('response_type=code')
    // URL parameters are encoded, so check for encoded version
    expect(url).toContain(
      'redirect_uri=https%3A%2F%2Fconsole.anthropic.com%2Foauth%2Fcode%2Fcallback'
    )
    expect(url).toContain('scope=org%3Acreate_api_key')
    expect(url).toContain('code=true')
  })

  it('URL encodes parameters correctly', () => {
    const url = buildAuthorizationURL({
      mode: 'max',
      pkceChallenge: 'challenge+with/special=chars',
      state: 'state-value',
    })

    // URL should be properly encoded
    expect(url).not.toContain('+with/special=chars')
    expect(url).toContain('challenge%2Bwith%2Fspecial%3Dchars')
  })
})

describe('exchangeCode', () => {
  beforeEach(() => {
    // Mock fetch to avoid real HTTP requests
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          expires_in: 3600,
        }),
        { status: 200 }
      )
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('throws error when code is empty', async () => {
    await expect(
      exchangeCode({
        code: '',
        verifier: 'test-verifier',
      })
    ).rejects.toThrow()
  })

  it('throws error when verifier is empty', async () => {
    await expect(
      exchangeCode({
        code: 'test-code',
        verifier: '',
      })
    ).rejects.toThrow()
  })

  it('handles code with hash fragment', async () => {
    // The OpenCode implementation splits on # to handle code#state format
    const result = await exchangeCode({
      code: 'test-code#test-state',
      verifier: 'test-verifier',
    })

    expect(result.accessToken).toBe('test-access-token')
    expect(result.refreshToken).toBe('test-refresh-token')
  })

  it('returns tokens on successful exchange', async () => {
    const result = await exchangeCode({
      code: 'valid-code',
      verifier: 'valid-verifier',
    })

    expect(result.accessToken).toBe('test-access-token')
    expect(result.refreshToken).toBe('test-refresh-token')
    expect(result.expiresAtMs).toBeGreaterThan(Date.now())
  })

  it('throws on non-ok response', async () => {
    globalThis.fetch = mock(async () => {
      return new Response('{"error": "invalid_grant"}', { status: 400 })
    }) as unknown as typeof fetch

    await expect(
      exchangeCode({
        code: 'invalid-code',
        verifier: 'test-verifier',
      })
    ).rejects.toThrow(/Token exchange failed/)
  })
})

describe('refreshTokens', () => {
  beforeEach(() => {
    // Mock fetch to avoid real HTTP requests
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'refreshed-access-token',
          refresh_token: 'new-refresh-token',
          expires_in: 3600,
        }),
        { status: 200 }
      )
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('throws error when refreshToken is empty', async () => {
    await expect(refreshTokens('')).rejects.toThrow()
  })

  it('returns tokens on successful refresh', async () => {
    const result = await refreshTokens('valid-refresh-token')

    expect(result.accessToken).toBe('refreshed-access-token')
    expect(result.refreshToken).toBe('new-refresh-token')
    expect(result.expiresAtMs).toBeGreaterThan(Date.now())
  })

  it('preserves original refresh token if not returned', async () => {
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'refreshed-access-token',
          // No refresh_token in response
          expires_in: 3600,
        }),
        { status: 200 }
      )
    }) as unknown as typeof fetch

    const result = await refreshTokens('original-refresh-token')

    expect(result.accessToken).toBe('refreshed-access-token')
    expect(result.refreshToken).toBe('original-refresh-token')
  })

  it('throws on non-ok response', async () => {
    globalThis.fetch = mock(async () => {
      return new Response('{"error": "invalid_grant"}', { status: 401 })
    }) as unknown as typeof fetch

    await expect(refreshTokens('expired-refresh-token')).rejects.toThrow(/Token refresh failed/)
  })
})
