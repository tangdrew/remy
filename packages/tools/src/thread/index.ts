/**
 * Thread Control Tools Plugin
 *
 * Provides tools for agents to interact with thread state, including:
 * - request_user_input: Pause execution and request information from the user
 *
 * This enables human-in-the-loop (HIL) patterns where the AI can yield control
 * back to the user when it needs clarification, decisions, or additional context.
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'

/**
 * Waiting type classification for thread state
 */
export type WaitingType = 'question' | 'approval' | 'manual'

/**
 * Handler interface for thread state updates
 * Must be provided in config during init()
 */
export interface ThreadHandlers {
  /**
   * Set thread to waiting state
   * @param threadId - The thread to update
   * @param reason - Human-readable description of what's needed
   * @param waitingType - Classification of the wait type
   */
  setWaiting: (threadId: string, reason: string, waitingType: WaitingType) => Promise<void>
}

/**
 * Configuration for ThreadPlugin
 */
export interface ThreadPluginConfig {
  /** Thread ID this plugin is operating on */
  threadId: string
  /** Handlers for thread state updates */
  handlers: ThreadHandlers
}

/**
 * Arguments for request_user_input tool
 */
interface RequestUserInputArgs {
  /** Brief description of what information is needed (shown in UI) */
  reason: string
  /** Optional list of specific questions to ask the user */
  questions?: string[]
}

/**
 * Thread Control Tools Plugin Implementation
 */
export class ThreadPlugin implements ToolPlugin {
  namespace = 'thread'
  private initialized = false
  private threadId: string | null = null
  private handlers: ThreadHandlers | null = null

  tools: ToolDefinition[] = [
    {
      name: 'request_user_input',
      description: `Request information or clarification from the user. Use this when you need:
- Missing details required to proceed (dates, names, preferences, etc.)
- A decision or choice from the user
- Clarification on ambiguous instructions
- Approval before taking a significant action

The thread will be paused until the user responds. Your message to the user should clearly explain what you need and why.`,
      inputSchema: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            description:
              'Brief description of what you need from the user. This will be shown in the UI as the waiting reason. Keep it concise but informative (e.g., "Need ceremony date and guest count", "Awaiting approval for file deletion").',
          },
          questions: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Optional list of specific questions to include. These help structure your request clearly.',
          },
        },
        required: ['reason'],
      },
      annotations: {
        destructiveHint: false,
        readOnlyHint: false,
        idempotentHint: true,
      },
    },
  ]

  async init(config: unknown): Promise<void> {
    if (!config || typeof config !== 'object') {
      throw new Error('ThreadPlugin requires config object')
    }

    const cfg = config as Record<string, unknown>

    if (typeof cfg.threadId !== 'string') {
      throw new Error('ThreadPlugin config.threadId is required')
    }

    if (!cfg.handlers || typeof cfg.handlers !== 'object') {
      throw new Error('ThreadPlugin config.handlers is required')
    }

    const handlers = cfg.handlers as Record<string, unknown>
    if (typeof handlers.setWaiting !== 'function') {
      throw new Error('ThreadPlugin config.handlers.setWaiting must be a function')
    }

    this.threadId = cfg.threadId
    this.handlers = cfg.handlers as ThreadHandlers
    this.initialized = true
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.initialized || !this.threadId || !this.handlers) {
      throw new Error('ThreadPlugin not initialized')
    }

    switch (toolName) {
      case 'request_user_input':
        return await this.requestUserInput(args as RequestUserInputArgs)
      default:
        throw new Error(`Unknown tool: ${toolName}`)
    }
  }

  private async requestUserInput(args: RequestUserInputArgs): Promise<ToolResult> {
    if (!this.handlers || !this.threadId) {
      throw new Error('Not initialized')
    }

    const { reason, questions } = args

    if (!reason || typeof reason !== 'string') {
      return {
        success: false,
        error: 'reason is required and must be a string',
      }
    }

    // Build a detailed reason that includes questions if provided
    let fullReason = reason
    if (questions && questions.length > 0) {
      fullReason = `${reason}\n\nQuestions:\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
    }

    try {
      // Set the thread to waiting state
      await this.handlers.setWaiting(this.threadId, fullReason, 'question')

      return {
        success: true,
        threadId: this.threadId,
        waitingType: 'question',
        reason: fullReason,
        message:
          'Thread paused. Waiting for user input. The user will see your questions and can respond when ready.',
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      return {
        success: false,
        error: `Failed to set waiting state: ${errorMessage}`,
      }
    }
  }

  async destroy(): Promise<void> {
    this.initialized = false
    this.threadId = null
    this.handlers = null
  }
}

/**
 * Create a ThreadPlugin instance
 */
export function createThreadPlugin(): ToolPlugin {
  return new ThreadPlugin()
}

export default createThreadPlugin
