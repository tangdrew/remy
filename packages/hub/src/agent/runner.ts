/**
 * Agent Runner - orchestrates LLM conversations with tool use
 *
 * The AgentRunner manages the agent loop:
 * 1. Builds conversation history from thread
 * 2. Calls LLM with available tools
 * 3. Routes tool calls to workers
 * 4. Continues conversation with tool results
 * 5. Handles cancellation and errors
 */

import Anthropic from '@anthropic-ai/sdk'
import type { Database } from '../db/client.js'
import { listMessages, createMessage } from '../db/queries/messages.js'
import { createToolCall, updateToolCall } from '../db/queries/tool-calls.js'
import { updateThread } from '../db/queries/threads.js'
import { getAvailableTools, routeToolCall, type AnthropicTool } from './tools.js'
import type { Message } from '@remy/core/types/message'
import type {
  MessageParam,
  ContentBlock,
  TextBlock,
  ToolUseBlock,
} from '@anthropic-ai/sdk/resources/messages'

/**
 * Configuration for AgentRunner
 */
export interface AgentConfig {
  /** Anthropic API key */
  apiKey: string
  /** Model to use (default: claude-3-5-sonnet-20241022) */
  model?: string
  /** Maximum tokens to generate (default: 4096) */
  maxTokens?: number
  /** System prompt (optional) */
  systemPrompt?: string
}

/**
 * AgentRunner manages LLM conversations with tool execution
 *
 * Example usage:
 * ```typescript
 * const runner = new AgentRunner(db, { apiKey: process.env.ANTHROPIC_API_KEY })
 * await runner.run('thread_123', 'What's on my calendar?')
 * ```
 */
export class AgentRunner {
  private client: Anthropic
  private db: Database
  private config: Required<AgentConfig>
  private cancelRequested = false

  constructor(db: Database, config: AgentConfig) {
    this.db = db
    this.client = new Anthropic({ apiKey: config.apiKey })
    this.config = {
      apiKey: config.apiKey,
      model: config.model || 'claude-3-5-sonnet-20241022',
      maxTokens: config.maxTokens || 4096,
      systemPrompt: config.systemPrompt || 'You are a helpful AI assistant.',
    }
  }

  /**
   * Run the agent for a thread with a new user message
   *
   * This is the main entry point for starting or continuing a conversation.
   *
   * @param threadId - Thread ID to run in
   * @param userMessage - User's message content
   * @returns Final assistant message
   */
  async run(threadId: string, userMessage: string): Promise<string> {
    this.cancelRequested = false

    // Store user message
    await createMessage({
      threadId,
      role: 'user',
      content: userMessage,
    })

    // Update thread status to active
    await updateThread(threadId, { status: 'active' })

    try {
      // Run agent loop
      const response = await this.agentLoop(threadId)

      // Update thread status to completed
      await updateThread(threadId, { status: 'completed' })

      return response
    } catch (error) {
      // Update thread status to error
      await updateThread(threadId, { status: 'error' })
      throw error
    }
  }

  /**
   * Continue an existing conversation
   *
   * Continues the agent loop from the current state of the thread.
   *
   * @param threadId - Thread ID to continue
   * @returns Final assistant message
   */
  async continue(threadId: string): Promise<string> {
    this.cancelRequested = false

    // Update thread status to active
    await updateThread(threadId, { status: 'active' })

    try {
      const response = await this.agentLoop(threadId)

      // Update thread status to completed
      await updateThread(threadId, { status: 'completed' })

      return response
    } catch (error) {
      // Update thread status to error
      await updateThread(threadId, { status: 'error' })
      throw error
    }
  }

  /**
   * Cancel the current agent execution
   *
   * Sets a flag that will stop the agent loop at the next safe point.
   */
  cancel(): void {
    this.cancelRequested = true
  }

  /**
   * Main agent loop - calls LLM, executes tools, continues until done
   *
   * @param threadId - Thread to run the loop for
   * @returns Final assistant message text
   */
  private async agentLoop(threadId: string): Promise<string> {
    let loopCount = 0
    const MAX_LOOPS = 25 // Safety limit to prevent infinite loops

    while (loopCount < MAX_LOOPS) {
      if (this.cancelRequested) {
        throw new Error('Agent execution cancelled')
      }

      loopCount++

      // Build conversation history
      const messages = await this.buildMessages(threadId)

      // Get available tools
      const tools = await getAvailableTools(this.db)

      // Call LLM
      const response = await this.client.messages.create({
        model: this.config.model,
        max_tokens: this.config.maxTokens,
        system: this.config.systemPrompt,
        messages,
        tools: tools.length > 0 ? tools : undefined,
      })

      // Check stop reason
      if (response.stop_reason === 'end_turn') {
        // Agent is done, extract text response
        const textContent = response.content.find((c) => c.type === 'text') as TextBlock | undefined
        const assistantMessage = textContent?.text || ''

        // Store assistant message
        await createMessage({
          threadId,
          role: 'assistant',
          content: assistantMessage,
        })

        return assistantMessage
      }

      if (response.stop_reason === 'tool_use') {
        // Process tool calls
        await this.processToolUses(threadId, response.content)

        // Continue loop to get next response
        continue
      }

      // Max tokens or other stop reason
      if (response.stop_reason === 'max_tokens') {
        throw new Error('Agent hit max tokens limit')
      }

      // Unknown stop reason
      throw new Error(`Unexpected stop reason: ${response.stop_reason}`)
    }

    throw new Error('Agent exceeded maximum loop iterations')
  }

  /**
   * Build message array for Anthropic API from thread history
   *
   * @param threadId - Thread to build messages from
   * @returns Array of messages in Anthropic format
   */
  private async buildMessages(threadId: string): Promise<MessageParam[]> {
    const messages = await listMessages(threadId)

    return messages.map((msg: Message) => ({
      role: msg.role as 'user' | 'assistant',
      content: msg.content,
    }))
  }

  /**
   * Process tool use blocks from LLM response
   *
   * @param threadId - Thread context
   * @param content - Response content blocks
   */
  private async processToolUses(threadId: string, content: ContentBlock[]): Promise<void> {
    const toolResults: any[] = []

    // Store assistant message with tool uses
    const assistantContent = JSON.stringify(content)
    await createMessage({
      threadId,
      role: 'assistant',
      content: assistantContent,
    })

    // Process each tool use
    for (const block of content) {
      if (block.type !== 'tool_use') {
        continue
      }

      const toolUse = block as ToolUseBlock

      try {
        // Create tool call record
        const toolCall = await createToolCall({
          threadId,
          tool: toolUse.name,
          arguments: toolUse.input,
        })

        // Find worker for this tool
        const worker = await routeToolCall(this.db, toolUse.name)

        if (!worker) {
          // No worker available
          await updateToolCall(toolCall.id, {
            status: 'failed',
            error: { message: `No worker available for tool: ${toolUse.name}` },
            completedAt: new Date(),
          })

          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            is_error: true,
            content: `No worker available for tool: ${toolUse.name}`,
          })
          continue
        }

        // Update tool call with worker assignment
        await updateToolCall(toolCall.id, {
          workerId: worker.id,
          status: 'running',
          startedAt: new Date(),
        })

        // TODO: Actually execute tool on worker via protocol
        // For now, we're just creating the infrastructure
        // Real execution would send tool.call event to worker and await result

        // Placeholder for tool execution
        const result = { success: true, message: 'Tool execution not yet implemented' }

        // Update tool call with result
        await updateToolCall(toolCall.id, {
          status: 'completed',
          result,
          completedAt: new Date(),
        })

        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolUse.id,
          content: JSON.stringify(result),
        })
      } catch (error) {
        // Handle tool execution error
        toolResults.push({
          type: 'tool_result',
          tool_use_id: toolUse.id,
          is_error: true,
          content: error instanceof Error ? error.message : 'Unknown error',
        })
      }
    }

    // Store tool results as user message for next iteration
    if (toolResults.length > 0) {
      await createMessage({
        threadId,
        role: 'user',
        content: JSON.stringify(toolResults),
      })
    }
  }
}
