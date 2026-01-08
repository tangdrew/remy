/**
 * Cost calculation utilities for AI model usage
 *
 * Provides cost estimation for API calls based on token usage and model pricing.
 * OAuth (Max subscription) users are not charged for API usage.
 */

export type AuthMode = 'api-key' | 'oauth'

export interface ModelCost {
  inputCostPer1M: number // Cost per 1M input tokens in USD
  outputCostPer1M: number // Cost per 1M output tokens in USD
}

export interface CostResult {
  inputCost: number
  outputCost: number
  totalCost: number
  isOAuth: boolean
}

// Pricing for common models (USD per 1M tokens)
// Source: https://www.anthropic.com/pricing
const MODEL_COSTS: Record<string, ModelCost> = {
  // Claude 3.5 models
  'claude-3-5-sonnet-20241022': { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
  'claude-3-5-sonnet-latest': { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
  'claude-3-5-haiku-20241022': { inputCostPer1M: 0.8, outputCostPer1M: 4.0 },
  'claude-3-5-haiku-latest': { inputCostPer1M: 0.8, outputCostPer1M: 4.0 },

  // Claude 3 models
  'claude-3-opus-20240229': { inputCostPer1M: 15.0, outputCostPer1M: 75.0 },
  'claude-3-opus-latest': { inputCostPer1M: 15.0, outputCostPer1M: 75.0 },
  'claude-3-sonnet-20240229': { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
  'claude-3-haiku-20240307': { inputCostPer1M: 0.25, outputCostPer1M: 1.25 },

  // Claude 4 models (estimated)
  'claude-sonnet-4-20250514': { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
  'claude-4-sonnet-latest': { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },

  // Default fallback
  default: { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
}

/**
 * Get the cost configuration for a specific model
 */
export function getModelCost(modelId: string): ModelCost {
  return MODEL_COSTS[modelId] ?? MODEL_COSTS['default']!
}

/**
 * Calculate the cost for a given usage and model
 *
 * @param usage - Token usage from AI SDK (promptTokens, completionTokens)
 * @param modelId - The model identifier
 * @param authMode - Authentication mode (oauth users are not charged)
 */
export function calculateCost(usage: unknown, modelId: string, authMode: AuthMode): CostResult {
  // OAuth users (Max subscription) are not charged
  if (authMode === 'oauth') {
    return {
      inputCost: 0,
      outputCost: 0,
      totalCost: 0,
      isOAuth: true,
    }
  }

  // Extract token counts from usage object
  const usageObj = usage as { promptTokens?: number; completionTokens?: number } | null
  const inputTokens = usageObj?.promptTokens ?? 0
  const outputTokens = usageObj?.completionTokens ?? 0

  const costs = getModelCost(modelId)

  const inputCost = (inputTokens / 1_000_000) * costs.inputCostPer1M
  const outputCost = (outputTokens / 1_000_000) * costs.outputCostPer1M

  return {
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
    isOAuth: false,
  }
}

/**
 * Format a cost result for display
 */
export function formatCost(cost: CostResult): string {
  if (cost.isOAuth) {
    return 'Included with Max subscription'
  }

  if (cost.totalCost === 0) {
    return '$0.00'
  }

  if (cost.totalCost < 0.01) {
    return `$${cost.totalCost.toFixed(4)}`
  }

  return `$${cost.totalCost.toFixed(2)}`
}
