import type { TraceContext } from '@remy/core/tracing'
import type { ModelMessage, LanguageModel, Tool } from 'ai'
import { stepCountIs, streamText } from 'ai'

import {
  createMessage,
  updateMessage,
  getThreadMessagesWithParts,
  type MessageWithParts,
} from '../db/queries/messages.js'
import {
  createToolCall,
  completeToolCall,
  failToolCall,
  cancelThreadToolCalls,
} from '../db/queries/tool-calls.js'
import { createPart, updatePart } from '../db/queries/message-parts.js'
import { streamingManager } from '../streaming/manager.js'
import { calculateCost, formatCost, type AuthMode } from './cost.js'

export interface HubAgentConfig {
  model: LanguageModel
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
  workerTools: Record<string, Tool>
): Promise<{ text: string; finishReason: string | undefined; usage: unknown }> {
  const { threadId, clientId } = context

  // Track step index across multiple steps
  let stepIndex = 0

  console.log(`[agent] Starting conversation for thread ${threadId}, client ${clientId}`)
  console.log(`[agent] Step ${stepIndex} started`)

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

            console.log(`[agent] Tool calling: ${toolCall.toolName} (${toolCall.toolCallId})`)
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

            console.log(`[agent] Tool result: ${toolResult.toolCallId}`)
          }
        }

        console.log(`[agent] Step ${stepIndex} finished with reason: ${finishReason || 'unknown'}`)

        // Increment step index for next step (if any)
        stepIndex++

        // If there will be another step (finishReason indicates continuation),
        // log the next step start
        if (finishReason === 'tool-calls' || finishReason === 'length') {
          console.log(`[agent] Step ${stepIndex} started`)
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
      // TODO: Stream text deltas via Zero Sync
      process.stdout.write(chunk)
    }

    // If reasoning was present, emit reasoning.end
    // This is a placeholder for when AI SDK 6 exposes reasoning content
    if (currentReasoningId) {
      console.log(`[agent] Reasoning ended: ${currentReasoningId}`)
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

    // Calculate and log cost information
    // For OAuth users (Max subscription), cost will be zero
    if (agentConfig.modelId && agentConfig.authMode) {
      const cost = calculateCost(finalResult.usage, agentConfig.modelId, agentConfig.authMode)
      console.log(`[agent] Usage cost: ${formatCost(cost)}${cost.isOAuth ? ' (OAuth - free)' : ''}`)
    }

    // Save assistant message to database
    const assistantMessage = await createMessage({
      threadId,
      role: 'assistant',
      content: finalText,
    })

    console.log(`[agent] Message saved: ${assistantMessage.id}`)
    console.log(`[agent] Streaming ended for thread ${threadId}`)

    // Clean up any pending tool calls that weren't completed
    // This can happen if the AI decides to end the conversation mid-tool-call
    // or if there's an error during tool execution
    const cancelledCount = await cancelThreadToolCalls(threadId)
    if (cancelledCount > 0) {
      console.log(
        `[agent] Cancelled ${cancelledCount} pending tool calls for thread ${threadId} on completion`
      )
    }

    console.log(`[agent] Thread completed: ${threadId}`)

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

    console.error(
      `[agent] Error in thread ${threadId}:`,
      error instanceof Error ? error.message : 'Unknown error'
    )
    throw error
  }
}

// Export cost utilities for external use
export { calculateCost, formatCost, getModelCost, type AuthMode, type ModelCost } from './cost.js'

/**
 * Convert MessageWithParts to ModelMessage for AI SDK
 *
 * Filters out:
 * - Error messages (incomplete/failed streaming)
 * - Messages that result in empty content arrays
 */
function convertMessagesToModelMessages(messages: MessageWithParts[]): ModelMessage[] {
  return messages
    .filter((msg) => msg.status !== 'error')
    .map((msg): ModelMessage | null => {
      // For messages with parts, reconstruct the content from parts
      if (msg.parts && msg.parts.length > 0) {
        // Build content from parts
        const content: Array<{ type: string; text?: string; [key: string]: unknown }> = []

        for (const part of msg.parts) {
          if (part.type === 'text' && part.content) {
            content.push({ type: 'text', text: part.content })
          } else if (part.type === 'tool_call') {
            content.push({
              type: 'tool-call',
              toolCallId: part.tool_call_id!,
              toolName: part.tool_name!,
              args: part.tool_arguments,
            })
          } else if (part.type === 'tool_result') {
            content.push({
              type: 'tool-result',
              toolCallId: part.tool_call_id!,
              toolName: part.tool_name!,
              result: part.tool_result,
              isError: !!part.tool_error,
            })
          }
        }

        // Skip messages with empty content arrays (e.g., streaming messages with no content yet)
        if (content.length === 0) {
          return null
        }

        return {
          role: msg.role,
          content,
        } as ModelMessage
      }

      // For messages without parts (legacy), skip if content is empty
      if (!msg.content) {
        return null
      }

      return {
        role: msg.role,
        content: msg.content,
      } as ModelMessage
    })
    .filter((msg): msg is ModelMessage => msg !== null)
}

/**
 * Run agent with streaming support (Phase 4 implementation)
 *
 * This function implements the parts-based streaming model:
 * - Creates message parts in database
 * - Emits real-time deltas via streamingManager
 * - Handles text, tool calls, and tool results as separate parts
 */
export async function runAgentWithStreaming(
  threadId: string,
  assistantMessageId: string,
  agentConfig: ReturnType<typeof createHubAgent>,
  workerTools: Record<string, Tool>,
  context: ConversationContext
): Promise<void> {
  console.log(`[agent] Starting streaming for message ${assistantMessageId} in thread ${threadId}`)

  // Get conversation history with parts
  const messages = await getThreadMessagesWithParts(threadId)
  const modelMessages = convertMessagesToModelMessages(messages)

  let currentPartIndex = 0
  let textContent = ''
  let textPartId: string | null = null

  try {
    // Create initial text part (always part 0)
    const textPart = await createPart({
      messageId: assistantMessageId,
      partIndex: currentPartIndex,
      type: 'text',
      status: 'streaming',
      content: '',
    })
    textPartId = textPart.id

    // Note: streamingManager.startStream is called by the server before this function
    // Add the initial text part to the stream
    streamingManager.addPart(assistantMessageId, currentPartIndex, {
      type: 'text',
      status: 'streaming',
    })

    // Use AI SDK streamText
    const result = streamText({
      model: agentConfig.model,
      system: agentConfig.systemPrompt,
      messages: modelMessages,
      tools: workerTools,
      stopWhen: stepCountIs(agentConfig.maxSteps),
      onStepFinish: async ({ toolCalls, toolResults }) => {
        // Handle tool calls
        if (toolCalls && toolCalls.length > 0) {
          for (const tc of toolCalls) {
            currentPartIndex++

            // Extract arguments from AI SDK tool call
            const args = 'input' in tc && tc.input && typeof tc.input === 'object' ? tc.input : {}

            // Create tool_call part in database
            await createPart({
              messageId: assistantMessageId,
              partIndex: currentPartIndex,
              type: 'tool_call',
              status: 'pending',
              toolCallId: tc.toolCallId,
              toolName: tc.toolName,
              toolArguments: args,
            })

            // Notify streaming manager
            streamingManager.addPart(assistantMessageId, currentPartIndex, {
              type: 'tool_call',
              status: 'pending',
              tool_call_id: tc.toolCallId,
              tool_name: tc.toolName,
              tool_arguments: args,
            })

            console.log(`[agent] Tool call part ${currentPartIndex}: ${tc.toolName}`)
          }
        }

        // Handle tool results
        if (toolResults && toolResults.length > 0) {
          for (const tr of toolResults) {
            currentPartIndex++

            // Create tool_result part in database
            await createPart({
              messageId: assistantMessageId,
              partIndex: currentPartIndex,
              type: 'tool_result',
              status: 'completed',
              toolCallId: tr.toolCallId,
              toolResult: 'output' in tr ? tr.output : undefined,
              toolError: 'error' in tr && tr.error ? tr.error : undefined,
            })

            // Notify streaming manager
            streamingManager.addPart(assistantMessageId, currentPartIndex, {
              type: 'tool_result',
              status: 'completed',
              tool_call_id: tr.toolCallId,
            })
            streamingManager.completePart(assistantMessageId, currentPartIndex)

            console.log(`[agent] Tool result part ${currentPartIndex}: ${tr.toolCallId}`)
          }
        }
      },
    })

    // Stream text deltas
    for await (const chunk of result.textStream) {
      textContent += chunk
      streamingManager.pushDelta(assistantMessageId, 0, chunk) // Text is always part 0
    }

    // Wait for all steps to complete
    await result.steps

    // Update text part with final content
    if (textPartId) {
      await updatePart(textPartId, {
        content: textContent,
        status: 'completed',
      })
    }
    streamingManager.completePart(assistantMessageId, 0)

    // Update message status to completed
    await updateMessage(assistantMessageId, { status: 'completed' })
    streamingManager.completeStream(assistantMessageId)

    console.log(`[agent] Streaming completed for message ${assistantMessageId}`)

    // Schedule cleanup after delay
    streamingManager.cleanup(assistantMessageId)
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error(`[agent] Streaming error for message ${assistantMessageId}:`, errorMessage)

    // Update message to error status
    await updateMessage(assistantMessageId, {
      status: 'error',
      error: errorMessage,
    })

    // Notify streaming manager of error
    streamingManager.errorStream(assistantMessageId, errorMessage)

    throw error
  }
}
