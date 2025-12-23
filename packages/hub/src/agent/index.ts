import type { LanguageModel, Tool } from 'ai'
import { stepCountIs, streamText } from 'ai'

import { createMessage } from '../db/queries/messages.js'
import type { StreamManager } from '../streams/index.js'

export interface HubAgentConfig {
  model: LanguageModel
  streamManager: StreamManager
  maxSteps?: number
  systemPrompt?: string
}

export interface ConversationContext {
  threadId: string
  clientId: string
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
  }
}

/**
 * Runs a conversation turn with the agent using AI SDK 6's streamText
 */
export async function runAgentConversation(
  agentConfig: ReturnType<typeof createHubAgent>,
  prompt: string,
  context: ConversationContext,
  streamManager: StreamManager,
  workerTools: Record<string, Tool>
) {
  const { threadId, clientId } = context

  // Notify streaming start
  streamManager.publish('client', clientId, {
    type: 'assistant.streaming.start',
    threadId,
  })

  try {
    // Use AI SDK 6's streamText with tool loop
    const result = streamText({
      model: agentConfig.model,
      system: agentConfig.systemPrompt,
      prompt,
      tools: workerTools,
      stopWhen: stepCountIs(agentConfig.maxSteps),
      onStepFinish: ({ toolCalls, toolResults }) => {
        // Notify about tool calls
        if (toolCalls && toolCalls.length > 0) {
          for (const toolCall of toolCalls) {
            streamManager.publish('client', clientId, {
              type: 'tool.calling',
              callId: toolCall.toolCallId,
              tool: toolCall.toolName,
            })
          }
        }

        // Notify about tool results
        if (toolResults && toolResults.length > 0) {
          for (const toolResult of toolResults) {
            streamManager.publish('client', clientId, {
              type: 'tool.result',
              callId: toolResult.toolCallId,
              result: toolResult.output,
            })
          }
        }
      },
    })

    // Stream text deltas to client
    for await (const chunk of result.textStream) {
      streamManager.publish('client', clientId, {
        type: 'assistant.streaming.delta',
        threadId,
        delta: chunk,
      })
    }

    // Wait for full completion to get final data
    const finalText = await result.text
    const finalResult = {
      text: finalText,
      finishReason: await result.finishReason,
      usage: await result.usage,
    }

    // Save assistant message to database
    const assistantMessage = await createMessage({
      threadId,
      role: 'assistant',
      content: finalText,
    })

    // Send the complete message to client (for persistence in client's LiveStore)
    streamManager.publish('client', clientId, {
      type: 'message',
      message: assistantMessage,
    })

    // Notify streaming end
    streamManager.publish('client', clientId, {
      type: 'assistant.streaming.end',
      threadId,
    })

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
