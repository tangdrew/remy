import { createAnthropic } from '@ai-sdk/anthropic'
import type { LanguageModel } from 'ai'
import type { AnthropicAuth } from '../providers/anthropic-oauth'
import { createAnthropicWithOAuth } from '../providers/anthropic-oauth'
import { createTokenProvider } from '../providers/token-store'
import { FileTokenStore } from '../auth/storage'
import { OAUTH_CONFIG } from '../auth/oauth'
import type { AuthMode } from './cost.js'

export interface ModelConfig {
  provider: 'anthropic'
  modelId: string
  auth: AnthropicAuth
  authMode: AuthMode
}

/**
 * Creates a language model based on configuration
 */
export function createModel(config: ModelConfig): LanguageModel {
  const { provider: providerName, modelId, auth } = config

  if (providerName !== 'anthropic') {
    throw new Error(`Unsupported provider: ${providerName}`)
  }

  if (auth.mode === 'oauth') {
    const oauthProvider = createAnthropicWithOAuth({ auth })
    return oauthProvider(modelId)
  }

  // Standard API key mode - create a provider with API key, then get model
  const anthropicProvider = createAnthropic({
    apiKey: auth.apiKey,
  })
  return anthropicProvider(modelId)
}

/**
 * Default model configuration
 *
 * Detection order (can be overridden by AUTH_MODE env var):
 * 1. If AUTH_MODE=api-key, skip OAuth and use ANTHROPIC_API_KEY
 * 2. OAuth tokens in auth.json (if AUTH_MODE is not set or is 'oauth')
 * 3. ANTHROPIC_API_KEY environment variable
 * 4. API key passed as parameter
 */
export async function getDefaultModelConfig(apiKey?: string): Promise<ModelConfig> {
  // Check if AUTH_MODE forces a specific mode
  const authMode = process.env.AUTH_MODE?.toLowerCase()

  // If AUTH_MODE=api-key, skip OAuth check entirely
  if (authMode !== 'api-key') {
    // Check for OAuth tokens first
    const tokenStore = new FileTokenStore()
    const tokens = await tokenStore.getTokens()

    if (tokens) {
      // OAuth tokens available - use OAuth mode (zero cost for Max subscription)
      const tokenProvider = createTokenProvider(tokenStore, OAUTH_CONFIG.CLIENT_ID)
      return {
        provider: 'anthropic',
        modelId: 'claude-haiku-4-5-20251001',
        auth: {
          mode: 'oauth',
          tokenProvider,
        },
        authMode: 'oauth',
      }
    }
  }

  // Fall back to API key mode (standard pricing)
  // Priority: passed parameter > env var > empty string
  const resolvedApiKey = apiKey ?? process.env.ANTHROPIC_API_KEY ?? ''

  return {
    provider: 'anthropic',
    modelId: 'claude-haiku-4-5-20251001',
    auth: {
      mode: 'apiKey',
      apiKey: resolvedApiKey,
    },
    authMode: 'api-key',
  }
}
