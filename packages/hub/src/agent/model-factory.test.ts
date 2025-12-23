/**
 * Tests for Model Factory
 *
 * Tests model creation with API key and OAuth modes.
 */

import { describe, expect, it } from 'bun:test'
import { createModel, getDefaultModelConfig } from './model-factory'

describe('getDefaultModelConfig', () => {
  it('returns anthropic provider config', () => {
    const config = getDefaultModelConfig()

    expect(config.provider).toBe('anthropic')
    expect(config.modelId).toBe('claude-sonnet-4-20250514')
    expect(config.auth.mode).toBe('apiKey')
  })

  it('uses provided API key', () => {
    const config = getDefaultModelConfig('test-api-key')

    expect(config.auth.mode).toBe('apiKey')
    if (config.auth.mode === 'apiKey') {
      expect(config.auth.apiKey).toBe('test-api-key')
    }
  })

  it('falls back to env variable when no key provided', () => {
    const originalEnv = process.env.ANTHROPIC_API_KEY
    process.env.ANTHROPIC_API_KEY = 'env-api-key'

    const config = getDefaultModelConfig()

    expect(config.auth.mode).toBe('apiKey')
    if (config.auth.mode === 'apiKey') {
      expect(config.auth.apiKey).toBe('env-api-key')
    }

    // Restore
    if (originalEnv !== undefined) {
      process.env.ANTHROPIC_API_KEY = originalEnv
    } else {
      delete process.env.ANTHROPIC_API_KEY
    }
  })
})

describe('createModel', () => {
  it('creates model with API key auth', () => {
    const config = getDefaultModelConfig('test-key')
    const model = createModel(config)

    expect(model).toBeDefined()
    // The model ID is available on LanguageModelV3 but not in union type directly
    expect((model as { modelId: string }).modelId).toBe('claude-sonnet-4-20250514')
  })

  it('throws for unsupported provider', () => {
    const config = {
      provider: 'openai' as const,
      modelId: 'gpt-4',
      auth: { mode: 'apiKey' as const, apiKey: 'test' },
    }

    // @ts-expect-error - testing invalid provider
    expect(() => createModel(config)).toThrow('Unsupported provider')
  })

  it('creates model with OAuth auth', () => {
    const config = {
      provider: 'anthropic' as const,
      modelId: 'claude-sonnet-4-20250514',
      auth: {
        mode: 'oauth' as const,
        tokenProvider: {
          getAccessToken: async () => 'test-token',
        },
      },
    }

    const model = createModel(config)

    expect(model).toBeDefined()
    // The model ID is available on LanguageModelV3 but not in union type directly
    expect((model as { modelId: string }).modelId).toBe('claude-sonnet-4-20250514')
  })
})
