import { anthropic } from '@ai-sdk/anthropic'
import type { AnthropicAuth } from '../providers/anthropic-oauth'
import { createAnthropicWithOAuth } from '../providers/anthropic-oauth'

export interface ModelConfig {
  provider: 'anthropic'
  modelId: string
  auth: AnthropicAuth
}

/**
 * Creates a language model based on configuration
 */
export function createModel(config: ModelConfig) {
  const { provider, modelId, auth } = config

  if (provider !== 'anthropic') {
    throw new Error(`Unsupported provider: ${provider}`)
  }

  if (auth.mode === 'oauth') {
    const provider = createAnthropicWithOAuth({ auth })
    return provider(modelId)
  }

  // Standard API key mode
  return anthropic(modelId, {
    apiKey: auth.apiKey,
  })
}

/**
 * Default model configuration
 */
export function getDefaultModelConfig(apiKey?: string): ModelConfig {
  return {
    provider: 'anthropic',
    modelId: 'claude-sonnet-4-20250514',
    auth: apiKey
      ? { mode: 'apiKey', apiKey }
      : { mode: 'apiKey', apiKey: process.env.ANTHROPIC_API_KEY ?? '' },
  }
}
