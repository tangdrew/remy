/**
 * Schedule Executor - runs scheduled workflows with retry logic
 *
 * Handles:
 * - Creating schedule runs and threads
 * - Expanding template variables in prompts
 * - Filtering tools based on schedule.allowedTools
 * - Validating required tools are available before execution
 * - Running agent conversations
 * - Managing retry logic with exponential backoff
 *
 * NOTE: The Scheduler is responsible for updating next_run_at BEFORE triggering
 * execution to prevent race conditions. The executor only handles run status.
 */

import type { Schedule, ScheduleRun } from '@remy/core'
import type { ModelMessage, Tool } from 'ai'
import type { createHubAgent, runAgentConversation } from '../agent/index.js'
import type { HubDatabase } from '../db/drizzle-client.js'
import { createMessage, listMessages } from '../db/queries/messages.js'
import { createScheduleRun, updateScheduleRun } from '../db/queries/schedule-runs.js'
import { createThread } from '../db/queries/threads.js'
import type { StreamManager } from '../streams/index.js'
import { expandTemplate } from './cron.js'
import { functionRegistry } from './function-registry.js'

/**
 * Error thrown when required tools for a schedule are not available
 *
 * This is a retryable error - workers may come online later
 */
export class MissingToolsError extends Error {
  readonly requiredPatterns: string[]
  readonly availableTools: string[]
  readonly missingPatterns: string[]

  constructor(requiredPatterns: string[], availableTools: string[], missingPatterns: string[]) {
    const msg =
      `Required tools not available. Missing patterns: [${missingPatterns.join(', ')}]. ` +
      `Available tools: [${availableTools.slice(0, 10).join(', ')}${availableTools.length > 10 ? '...' : ''}]`
    super(msg)
    this.name = 'MissingToolsError'
    this.requiredPatterns = requiredPatterns
    this.availableTools = availableTools
    this.missingPatterns = missingPatterns
  }
}

export interface ScheduleExecutorOptions {
  db: HubDatabase
  streamManager: StreamManager
  agentConfig: ReturnType<typeof createHubAgent>
  /** Function to get current worker tools (called at execution time to get fresh tools) */
  getWorkerTools: () => Record<string, Tool>
}

export interface ExecuteOptions {
  /** Manual trigger (default: 'cron') */
  triggeredBy?: 'cron' | 'manual' | 'retry'
  /** Attempt number for retries (default: 1) */
  attemptNumber?: number
  /** ID of the run being retried (for retry attempts) */
  retryOfRunId?: string
  /** Scheduled time (defaults to now) */
  scheduledTime?: Date
}

/**
 * ScheduleExecutor executes scheduled workflows
 */
export class ScheduleExecutor {
  private db: HubDatabase
  private streamManager: StreamManager
  private agentConfig: ReturnType<typeof createHubAgent>
  private getWorkerTools: () => Record<string, Tool>
  private runAgentConversation: typeof runAgentConversation

  constructor(
    options: ScheduleExecutorOptions,
    runAgentConversationFn: typeof runAgentConversation
  ) {
    this.db = options.db
    this.streamManager = options.streamManager
    this.agentConfig = options.agentConfig
    this.getWorkerTools = options.getWorkerTools
    this.runAgentConversation = runAgentConversationFn
  }

  /**
   * Execute a schedule - routes to appropriate execution method based on type
   */
  async execute(schedule: Schedule, options: ExecuteOptions = {}): Promise<ScheduleRun> {
    if (schedule.execution === 'function') {
      return this.executeFunctionSchedule(schedule, options)
    } else {
      return this.executeAgentSchedule(schedule, options)
    }
  }

  /**
   * @deprecated Use execute() instead. Kept for backward compatibility.
   */
  async executeSchedule(schedule: Schedule, options: ExecuteOptions = {}): Promise<ScheduleRun> {
    return this.execute(schedule, options)
  }

  /**
   * Execute a function schedule
   *
   * Flow:
   * 1. Create schedule_run record with status='running', execution='function'
   * 2. Look up function in registry
   * 3. Execute function with config
   * 4. Store result as JSON in run.result
   * 5. Mark run as 'completed' or 'failed'
   * 6. Handle retries on failure
   */
  private async executeFunctionSchedule(
    schedule: Schedule & {
      execution: 'function'
      function: string
      config?: Record<string, unknown>
    },
    options: ExecuteOptions = {}
  ): Promise<ScheduleRun> {
    const startTime = Date.now()
    const triggeredBy = options.triggeredBy ?? 'cron'
    const attemptNumber = options.attemptNumber ?? 1
    const scheduledTime = options.scheduledTime ?? new Date()

    // Step 1: Create schedule_run record with status='running', execution='function'
    let run = await createScheduleRun({
      scheduleId: schedule.id,
      scheduledTime,
      triggeredBy,
      attemptNumber,
      retryOfRunId: options.retryOfRunId,
      execution: 'function',
    })

    try {
      // Step 2: Look up function in registry
      const fn = functionRegistry.get(schedule.function)
      if (!fn) {
        throw new Error(`Function not found in registry: ${schedule.function}`)
      }

      console.log(`[scheduler] Executing function schedule ${schedule.id}: ${schedule.function}`)

      // Step 3: Execute function with config
      const result = await fn.handler(schedule.config)

      // Step 4: Store result as JSON in run.result
      const resultJson = JSON.stringify(result)
      const durationMs = Date.now() - startTime

      run =
        (await updateScheduleRun(run.id, {
          status: 'completed',
          completedAt: new Date(),
          durationMs,
          result: resultJson,
        })) || run

      console.log(`[scheduler] Function schedule ${schedule.id} completed in ${durationMs}ms`)

      return run
    } catch (error) {
      // Step 5: Mark run as 'failed'
      const durationMs = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      const errorStack = error instanceof Error ? error.stack : undefined
      const errorType = error instanceof Error ? error.constructor.name : 'Error'

      run =
        (await updateScheduleRun(run.id, {
          status: 'failed',
          completedAt: new Date(),
          durationMs,
          errorMessage,
          errorStack,
          errorType,
        })) || run

      // Step 6: Schedule retry if enabled and attempts remaining
      if (schedule.retryEnabled && attemptNumber < schedule.maxRetries) {
        await this.scheduleRetry(run, schedule)
      }

      throw error
    }
  }

  /**
   * Execute an agent schedule
   *
   * Flow:
   * 1. Create schedule_run record with status='running', execution='agent'
   * 2. Create thread with sourceType='schedule', sourceId=schedule.id
   * 3. Update run with threadId
   * 4. Create user message from schedule.prompt (expand template variables)
   * 5. Filter tools based on allowedTools
   * 6. Run agent conversation with clientId='schedule:{id}'
   * 7. Mark run as 'completed' or 'failed'
   * 8. For one-time schedules: disable after execution
   * 9. For recurring schedules: calculate nextRunAt
   */
  private async executeAgentSchedule(
    schedule: Schedule & {
      execution: 'agent'
      prompt: string
      threadTitleTemplate: string | null
      allowedTools: string[]
    },
    options: ExecuteOptions = {}
  ): Promise<ScheduleRun> {
    const startTime = Date.now()
    const triggeredBy = options.triggeredBy ?? 'cron'
    const attemptNumber = options.attemptNumber ?? 1
    const scheduledTime = options.scheduledTime ?? new Date()

    // Step 1: Create schedule_run record with status='running', execution='agent'
    let run = await createScheduleRun({
      scheduleId: schedule.id,
      scheduledTime,
      triggeredBy,
      attemptNumber,
      retryOfRunId: options.retryOfRunId,
      execution: 'agent',
    })

    try {
      // Step 2: Create thread with sourceType='schedule', sourceId=schedule.id
      const threadTitle = schedule.threadTitleTemplate
        ? expandTemplate(schedule.threadTitleTemplate, schedule)
        : `Scheduled: ${schedule.name} - ${new Date().toISOString()}`

      const thread = await createThread({
        title: threadTitle,
        sourceType: 'schedule',
        sourceId: schedule.id,
      })

      // Step 3: Update run with threadId
      run = (await updateScheduleRun(run.id, { threadId: thread.id })) || run

      // Step 4: Create user message from schedule.prompt (expand template variables)
      const expandedPrompt = expandTemplate(schedule.prompt, schedule)
      await createMessage({
        threadId: thread.id,
        role: 'user',
        content: expandedPrompt,
      })

      // Step 5: Filter tools based on allowedTools (auto-approved for scheduled execution)
      const filteredTools = this.filterTools(schedule.allowedTools)
      const toolNames = Object.keys(filteredTools)
      console.log(
        `[scheduler] Executing schedule ${schedule.id} with ${toolNames.length} auto-approved tools:`,
        toolNames.slice(0, 5).join(', ') + (toolNames.length > 5 ? '...' : '')
      )

      // Step 5b: Validate that required tools are available
      // Check that each pattern in allowedTools matches at least one available tool
      const missingPatterns = this.findMissingPatterns(schedule.allowedTools, toolNames)
      if (missingPatterns.length > 0) {
        console.error(
          `[scheduler] Schedule ${schedule.id} is missing required tools!`,
          `\n  Missing patterns: [${missingPatterns.join(', ')}]`,
          `\n  Available tools: [${toolNames.join(', ')}]`,
          `\n  This usually means no worker is online that provides these tools.`
        )
        throw new MissingToolsError(schedule.allowedTools, toolNames, missingPatterns)
      }

      // Step 6: Run agent conversation with clientId='schedule:{id}'
      const messageList = await listMessages(thread.id)
      const messages = messageList.map((msg) => ({
        role: msg.role,
        content: msg.content,
      })) as ModelMessage[]

      await this.runAgentConversation(
        this.agentConfig,
        messages,
        {
          threadId: thread.id,
          clientId: `schedule:${schedule.id}`,
        },
        this.streamManager,
        filteredTools
      )

      // Step 7: Mark run as 'completed'
      const durationMs = Date.now() - startTime
      run =
        (await updateScheduleRun(run.id, {
          status: 'completed',
          completedAt: new Date(),
          durationMs,
        })) || run

      // NOTE: next_run_at and enabled status are now updated by the Scheduler
      // BEFORE triggering execution to prevent race conditions. The executor
      // only handles run status updates.

      return run
    } catch (error) {
      // Mark run as 'failed'
      const durationMs = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      const errorStack = error instanceof Error ? error.stack : undefined
      const errorType = error instanceof Error ? error.constructor.name : 'Error'

      run =
        (await updateScheduleRun(run.id, {
          status: 'failed',
          completedAt: new Date(),
          durationMs,
          errorMessage,
          errorStack,
          errorType,
        })) || run

      // Schedule retry if enabled and attempts remaining
      // For MissingToolsError, always retry (workers may come online)
      const isMissingTools = error instanceof MissingToolsError
      const shouldRetry = schedule.retryEnabled && attemptNumber < schedule.maxRetries

      if (shouldRetry) {
        if (isMissingTools) {
          console.log(
            `[scheduler] Missing tools for schedule ${schedule.id} - will retry when workers come online`,
            `(attempt ${attemptNumber}/${schedule.maxRetries})`
          )
        }
        await this.scheduleRetry(run, schedule, isMissingTools)
      } else if (isMissingTools) {
        // No more retries but this was a missing tools error - log prominently
        console.error(
          `[scheduler] ALERT: Schedule ${schedule.id} failed after ${attemptNumber} attempts due to missing tools.`,
          `\n  Required: [${schedule.allowedTools?.join(', ')}]`,
          `\n  Check that workers are running and the required plugins are loaded.`
        )
      }

      // NOTE: next_run_at is now updated by the Scheduler BEFORE triggering,
      // so we don't need to update it here even on failure.

      throw error
    }
  }

  /**
   * Filter tools based on allowedTools list and auto-approve for scheduled execution
   *
   * IMPORTANT: For scheduled workflows, all tools are auto-approved since there's
   * no user present to approve. This is per the design doc Section 7.
   *
   * If allowedTools is empty, return all tools.
   * Otherwise, return only tools that match the allowed patterns.
   *
   * Patterns can be:
   * - Exact match: "shell_exec"
   * - Prefix match: "obsidian_*" (all obsidian tools)
   * - Suffix match: "*_read" (all tools ending in _read)
   * - Wildcard: "*" (all tools)
   */
  private filterTools(allowedTools: string[]): Record<string, Tool> {
    // Get fresh tools at execution time
    const currentTools = this.getWorkerTools()

    // For scheduled workflows, wrap all tools to auto-approve
    // (set needsApproval to false) since there's no user to approve
    const autoApprovedTools: Record<string, Tool> = {}

    for (const [toolName, originalTool] of Object.entries(currentTools)) {
      // Check if tool should be included based on allowedTools filter
      if (allowedTools && allowedTools.length > 0) {
        let matches = false
        for (const pattern of allowedTools) {
          if (this.matchesPattern(toolName, pattern)) {
            matches = true
            break
          }
        }
        if (!matches) continue
      }

      // Create a copy of the tool with needsApproval set to false
      // This allows scheduled workflows to run without waiting for approval
      autoApprovedTools[toolName] = {
        ...originalTool,
        needsApproval: false,
      } as Tool
    }

    return autoApprovedTools
  }

  /**
   * Check if a tool name matches a pattern
   *
   * Supports:
   * - "*" matches all tools
   * - "prefix_*" matches tools starting with "prefix_"
   * - "*_suffix" matches tools ending with "_suffix"
   * - "exact_name" matches exactly
   */
  private matchesPattern(toolName: string, pattern: string): boolean {
    if (pattern === '*') {
      return true
    }

    if (pattern.endsWith('*')) {
      // Prefix match: "obsidian_*"
      const prefix = pattern.slice(0, -1)
      return toolName.startsWith(prefix)
    }

    if (pattern.startsWith('*')) {
      // Suffix match: "*_read"
      const suffix = pattern.slice(1)
      return toolName.endsWith(suffix)
    }

    // Exact match
    return toolName === pattern
  }

  /**
   * Find patterns from allowedTools that don't match any available tool
   *
   * This is used to detect when a schedule requires tools that aren't available
   * (e.g., worker is offline, plugin not loaded).
   *
   * @param patterns - Tool patterns from schedule.allowedTools
   * @param availableTools - Currently available tool names
   * @returns Patterns that don't match any available tool
   */
  private findMissingPatterns(patterns: string[], availableTools: string[]): string[] {
    if (!patterns || patterns.length === 0) {
      // No patterns specified = no requirements
      return []
    }

    const missing: string[] = []

    for (const pattern of patterns) {
      // Check if any available tool matches this pattern
      const hasMatch = availableTools.some((toolName) => this.matchesPattern(toolName, pattern))
      if (!hasMatch) {
        missing.push(pattern)
      }
    }

    return missing
  }

  /**
   * Schedule a retry with exponential backoff
   *
   * Uses schedule's retry configuration:
   * - retryDelayMs: base delay
   * - retryBackoffMultiplier: multiplier for each attempt
   *
   * Retry delay = retryDelayMs * (retryBackoffMultiplier ^ (attemptNumber - 1))
   *
   * For missing tools errors, we use a longer base delay (5 minutes minimum)
   * since we're waiting for workers to come online.
   *
   * @param run - The failed schedule run
   * @param schedule - The schedule configuration
   * @param isMissingTools - Whether this retry is due to missing tools
   */
  private async scheduleRetry(
    run: ScheduleRun,
    schedule: Schedule,
    isMissingTools = false
  ): Promise<void> {
    const nextAttempt = run.attemptNumber + 1

    // For missing tools, use a longer base delay (5 minutes) since we're waiting for workers
    const baseDelay = isMissingTools
      ? Math.max(schedule.retryDelayMs, 5 * 60 * 1000) // At least 5 minutes
      : schedule.retryDelayMs

    const delay = this.calculateRetryDelay(run.attemptNumber, {
      ...schedule,
      retryDelayMs: baseDelay,
    })

    const delayFormatted =
      delay >= 60000 ? `${Math.round(delay / 60000)}m` : `${Math.round(delay / 1000)}s`

    console.log(
      `[scheduler] Scheduling retry for run ${run.id} (attempt ${nextAttempt}/${schedule.maxRetries}) in ${delayFormatted}`,
      isMissingTools ? '(waiting for workers)' : ''
    )

    // Schedule retry by updating schedule's nextRunAt
    // Note: This is a simple implementation. For production, consider using a proper job queue
    const retryAt = new Date(Date.now() + delay)

    // We'll execute the retry in the background after the delay
    setTimeout(async () => {
      try {
        await this.execute(schedule, {
          triggeredBy: 'retry',
          attemptNumber: nextAttempt,
          retryOfRunId: run.id,
          scheduledTime: retryAt,
        })
      } catch (error) {
        console.error(`[scheduler] Retry failed for run ${run.id} (attempt ${nextAttempt}):`, error)
      }
    }, delay)
  }

  /**
   * Calculate retry delay with exponential backoff
   *
   * Formula: retryDelayMs * (retryBackoffMultiplier ^ (attemptNumber - 1))
   */
  private calculateRetryDelay(attemptNumber: number, schedule: Schedule): number {
    const baseDelay = schedule.retryDelayMs
    const multiplier = schedule.retryBackoffMultiplier
    const exponent = attemptNumber - 1

    return Math.floor(baseDelay * Math.pow(multiplier, exponent))
  }
}
