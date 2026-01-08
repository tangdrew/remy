import type { TraceContext } from '@remy/core/tracing'
import type { ModelMessage, LanguageModel, Tool } from 'ai'
import { stepCountIs, streamText } from 'ai'

import { createMessage } from '../db/queries/messages.js'
import {
  createToolCall,
  completeToolCall,
  failToolCall,
  cancelThreadToolCalls,
} from '../db/queries/tool-calls.js'
import type { StreamManager } from '../streams/index.js'
import { calculateCost, formatCost, type AuthMode } from './cost.js'

export interface HubAgentConfig {
  model: LanguageModel
  streamManager: StreamManager
  maxSteps?: number
  systemPrompt?: string
  modelId?: string
  authMode?: AuthMode
}

export interface ConversationContext {
  threadId: string
  clientId: string
  /** Parent trace context for distributed tracing (reserved for future use) */
  parentTraceContext?: TraceContext
}

/**
 * Creates the hub agent configuration
 *
 * All tools come from connected workers - there's no special handling
 * for any particular tool type. Workers register their tools on connection,
 * and the hub makes them available to the agent.
 */
export function createHubAgent(config: HubAgentConfig) {
  return {
    model: config.model,
    maxSteps: config.maxSteps ?? 20,
    systemPrompt:
      config.systemPrompt ??
      `You are a helpful assistant with access to various tools.
When using tools that modify files or execute commands, be careful and precise.
If a tool requires approval, wait for the user to approve before proceeding.`,
    modelId: config.modelId,
    authMode: config.authMode,
  }
}

/**
 * Runs a conversation turn with the agent using AI SDK 6's streamText
 *
 * Uses the `messages` parameter to support full multi-turn conversations.
 * AI SDK 6 supports both `prompt` (single-turn) and `messages` (multi-turn).
 */
export async function runAgentConversation(
  agentConfig: ReturnType<typeof createHubAgent>,
  messages: ModelMessage[],
  context: ConversationContext,
  streamManager: StreamManager,
  workerTools: Record<string, Tool>
): Promise<{ text: string; finishReason: string | undefined; usage: unknown }> {
  const { threadId, clientId } = context

  // Track step index across multiple steps
  let stepIndex = 0

  // Notify streaming start
  streamManager.publish('client', clientId, {
    type: 'assistant.streaming.start',
    threadId,
  })

  // Emit step.start for the first step
  streamManager.publish('client', clientId, {
    type: 'step.start',
    threadId,
    stepIndex: 0,
  })

  try {
    // Use AI SDK 6's streamText with tool loop and full conversation history
    const result = streamText({
      model: agentConfig.model,
      system: agentConfig.systemPrompt,
      messages, // Use messages array for multi-turn conversation support
      tools: workerTools,
      stopWhen: stepCountIs(agentConfig.maxSteps),
      onStepFinish: async ({ toolCalls, toolResults, finishReason }) => {
        // Notify about tool calls and save to database
        if (toolCalls && toolCalls.length > 0) {
          for (const toolCall of toolCalls) {
            // Normalize arguments - AI SDK may provide them in different formats
            // Ensure we have a proper object for storage
            // Note: AI SDK v6 ToolCallPart has 'input' property containing the parsed arguments
            const args =
              'input' in toolCall && toolCall.input && typeof toolCall.input === 'object'
                ? toolCall.input
                : {}

            // Debug log for argument tracking
            if (Object.keys(args).length === 0) {
              console.log(
                `[agent] Tool call ${toolCall.toolName} has empty args. Raw toolCall:`,
                JSON.stringify(toolCall, null, 2)
              )
            }

            // Save tool call to database
            try {
              await createToolCall({
                id: toolCall.toolCallId,
                threadId,
                tool: toolCall.toolName,
                arguments: args,
              })
            } catch (error) {
              console.error('[agent] Failed to save tool call:', error)
            }

            streamManager.publish('client', clientId, {
              type: 'tool.calling',
              callId: toolCall.toolCallId,
              tool: toolCall.toolName,
              arguments: args,
            })
          }
        }

        // Notify about tool results and update database
        if (toolResults && toolResults.length > 0) {
          for (const toolResult of toolResults) {
            // Update tool call in database with result
            try {
              if ('error' in toolResult && toolResult.error) {
                await failToolCall(toolResult.toolCallId, toolResult.error)
              } else {
                await completeToolCall(toolResult.toolCallId, toolResult.output)
              }
            } catch (error) {
              console.error('[agent] Failed to update tool call:', error)
            }

            streamManager.publish('client', clientId, {
              type: 'tool.result',
              callId: toolResult.toolCallId,
              result: toolResult.output,
            })
          }
        }

        // Emit step.finish for the current step
        streamManager.publish('client', clientId, {
          type: 'step.finish',
          threadId,
          stepIndex,
          finishReason: finishReason || 'unknown',
        })

        // Increment step index for next step (if any)
        stepIndex++

        // If there will be another step (finishReason indicates continuation),
        // emit step.start for the next step
        if (finishReason === 'tool-calls' || finishReason === 'length') {
          streamManager.publish('client', clientId, {
            type: 'step.start',
            threadId,
            stepIndex,
          })
        }
      },
    })

    // Track reasoning state for proper event emission
    const currentReasoningId: string | null = null

    // Stream text deltas to client
    // Note: AI SDK 6 may provide reasoning content via fullStream
    // For now, we use textStream for backwards compatibility
    // TODO: Migrate to fullStream to support reasoning events when AI SDK exposes them
    for await (const chunk of result.textStream) {
      streamManager.publish('client', clientId, {
        type: 'assistant.streaming.delta',
        threadId,
        delta: chunk,
      })
    }

    // If reasoning was present, emit reasoning.end
    // This is a placeholder for when AI SDK 6 exposes reasoning content
    if (currentReasoningId) {
      streamManager.publish('client', clientId, {
        type: 'reasoning.end',
        threadId,
        reasoningId: currentReasoningId,
      })
    }

    // Wait for ALL steps to complete (including tool execution)
    // This is critical - textStream completes when text generation ends,
    // but tool calls may still be executing. Awaiting `steps` ensures
    // all tool executions finish before we proceed to cleanup.
    await result.steps

    // Now get final data - these will resolve immediately since steps are done
    const finalText = await result.text
    const finalResult = {
      text: finalText,
      finishReason: await result.finishReason,
      usage: await result.usage,
    }

    // Calculate and emit cost information
    // For OAuth users (Max subscription), cost will be zero
    if (agentConfig.modelId && agentConfig.authMode) {
      const cost = calculateCost(finalResult.usage, agentConfig.modelId, agentConfig.authMode)

      streamManager.publish('client', clientId, {
        type: 'usage.cost',
        threadId,
        usage: finalResult.usage,
        cost: {
          total: cost.totalCost,
          formatted: formatCost(cost),
          isOAuth: cost.isOAuth,
        },
      })
    }

    // Save assistant message to database
    const assistantMessage = await createMessage({
      threadId,
      role: 'assistant',
      content: finalText,
    })

    // Send the complete message to client (for persistence in client's database)
    streamManager.publish('client', clientId, {
      type: 'message',
      message: assistantMessage,
    })

    // Notify streaming end
    streamManager.publish('client', clientId, {
      type: 'assistant.streaming.end',
      threadId,
    })

    // Clean up any pending tool calls that weren't completed
    // This can happen if the AI decides to end the conversation mid-tool-call
    // or if there's an error during tool execution
    const cancelledCount = await cancelThreadToolCalls(threadId)
    if (cancelledCount > 0) {
      console.log(
        `[agent] Cancelled ${cancelledCount} pending tool calls for thread ${threadId} on completion`
      )
    }

    // Notify thread completed
    streamManager.publish('client', clientId, {
      type: 'thread.completed',
      threadId,
    })

    return {
      text: finalResult.text,
      finishReason: finalResult.finishReason,
      usage: finalResult.usage,
    }
  } catch (error) {
    // Clean up pending tool calls on error
    try {
      const cancelledCount = await cancelThreadToolCalls(threadId)
      if (cancelledCount > 0) {
        console.log(
          `[agent] Cancelled ${cancelledCount} pending tool calls for thread ${threadId} on error`
        )
      }
    } catch (cleanupError) {
      console.error('[agent] Failed to cancel pending tool calls on error:', cleanupError)
    }

    // Notify streaming end
    streamManager.publish('client', clientId, {
      type: 'assistant.streaming.end',
      threadId,
    })
    // Also send an error event separately
    streamManager.publish('client', clientId, {
      type: 'error',
      message: error instanceof Error ? error.message : 'Unknown error',
      threadId,
    })
    throw error
  }
}

// Export cost utilities for external use
export { calculateCost, formatCost, getModelCost, type AuthMode, type ModelCost } from './cost.js'
