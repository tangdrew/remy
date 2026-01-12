/**
 * AI Agent Integration for Remy Server
 *
 * Provides AI agent capabilities using the AI SDK.
 * This is a simplified version adapted from the hub's agent implementation.
 *
 * Key differences from hub:
 * - Uses SSE streaming instead of Zero Sync
 * - Simpler message model (no parts yet)
 * - Direct database writes instead of Zero mutators
 */

import { anthropic } from '@ai-sdk/anthropic'
import type { LanguageModel } from 'ai'
import { streamText } from 'ai'

// Simple message type for Phase 2C (no tool calls yet)
export interface SimpleMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export interface AgentConfig {
  /** Model to use (defaults to Claude 3.5 Sonnet) */
  modelId?: string
  /** Maximum number of agentic steps */
  maxSteps?: number
  /** Custom system prompt */
  systemPrompt?: string
}

export interface StreamEvent {
  type: 'text_delta' | 'complete' | 'error'
  delta?: string
  content?: string
  error?: string
}

/**
 * Create an AI agent with the specified configuration
 */
export function createAgent(config: AgentConfig = {}) {
  const modelId = config.modelId || 'claude-3-5-sonnet-20241022'
  const model = anthropic(modelId)

  return {
    model,
    maxSteps: config.maxSteps ?? 20,
    systemPrompt:
      config.systemPrompt ??
      `You are a helpful AI assistant. You provide clear, concise, and accurate responses.`,
  }
}

/**
 * Run agent conversation with streaming
 *
 * Returns an async generator that yields SSE events as the agent responds.
 *
 * @param messages Conversation history
 * @param config Agent configuration
 */
export async function* streamAgentResponse(
  messages: SimpleMessage[],
  config: AgentConfig = {}
): AsyncGenerator<StreamEvent, void, unknown> {
  const agent = createAgent(config)

  try {
    // Use AI SDK's streamText for streaming responses
    const result = streamText({
      model: agent.model as LanguageModel,
      system: agent.systemPrompt,
      messages,
      // TODO: Add tool support in future phases
      // tools: {},
      // maxSteps: agent.maxSteps,
    })

    // Stream text deltas as they arrive
    let fullContent = ''
    for await (const chunk of result.textStream) {
      fullContent += chunk
      yield {
        type: 'text_delta',
        delta: chunk,
      }
    }

    // Send completion event with full content
    yield {
      type: 'complete',
      content: fullContent,
    }
  } catch (error) {
    console.error('[agent] Error during streaming:', error)
    yield {
      type: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

/**
 * Convert messages from database format to AI SDK format
 */
export function convertToAIMessages(
  messages: Array<{ role: string; content: string }>
): SimpleMessage[] {
  return messages.map((msg) => ({
    role: msg.role as 'user' | 'assistant' | 'system',
    content: msg.content,
  }))
}
