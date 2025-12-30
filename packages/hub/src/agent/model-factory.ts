import { createAnthropic } from '@ai-sdk/anthropic'
import type { AnthropicAuth } from '../providers/anthropic-oauth'
import { createAnthropicWithOAuth } from '../providers/anthropic-oauth'

export interface ModelConfig {
  provider: 'anthropic'
  modelId: string
  auth: AnthropicAuth
}

import type { LanguageModel } from 'ai'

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
 */
export function getDefaultModelConfig(apiKey?: string): ModelConfig {
  return {
    provider: 'anthropic',
    modelId: 'claude-haiku-4-5-20251001',
    auth: apiKey
      ? { mode: 'apiKey', apiKey }
      : { mode: 'apiKey', apiKey: process.env.ANTHROPIC_API_KEY ?? '' },
  }
}
