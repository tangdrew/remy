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

import type { Schedule, ScheduleRun } from '@remy/core/types'
import { nanoid } from 'nanoid'
import type { ServerDatabase } from '../../db/drizzle-client'
import { scheduleRuns, threads } from '../../db/drizzle-schema'
import { expandTemplate } from './cron'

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
  db: ServerDatabase
  /** Function to get current worker tools (called at execution time to get fresh tools) */
  getWorkerTools: () => string[]
  /** Function to run agent conversation (injected to avoid circular dependencies) */
  runAgentConversation: (threadId: string, tools?: string[]) => Promise<void>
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
  private db: ServerDatabase
  private getWorkerTools: () => string[]
  private runAgentConversation: (threadId: string, tools?: string[]) => Promise<void>

  constructor(options: ScheduleExecutorOptions) {
    this.db = options.db
    this.getWorkerTools = options.getWorkerTools
    this.runAgentConversation = options.runAgentConversation
  }

  /**
   * Execute a schedule - routes to appropriate execution method based on type
   */
  async execute(schedule: Schedule, options: ExecuteOptions = {}): Promise<ScheduleRun> {
    if (schedule.execution === 'function') {
      return this.executeFunctionSchedule(schedule, options)
    }
    return this.executeAgentSchedule(schedule, options)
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
    schedule: Schedule & { execution: 'function' },
    options: ExecuteOptions = {}
  ): Promise<ScheduleRun> {
    const startTime = Date.now()
    const triggeredBy = options.triggeredBy ?? 'cron'
    const attemptNumber = options.attemptNumber ?? 1
    const scheduledTime = options.scheduledTime ?? new Date()

    // Step 1: Create schedule_run record
    const runId = nanoid()
    await this.db.insert(scheduleRuns).values({
      id: runId,
      schedule_id: schedule.id,
      execution: 'function',
      scheduled_time: scheduledTime.toISOString(),
      triggered_by: triggeredBy,
      attempt_number: attemptNumber,
      retry_of_run_id: options.retryOfRunId ?? null,
      started_at: new Date().toISOString(),
      status: 'running',
    })

    try {
      // Step 2-3: Execute function (placeholder - registry integration needed)
      console.log(`[scheduler] Function schedules not yet supported: ${schedule.function}`)
      throw new Error('Function schedules not yet implemented')
    } catch (error) {
      // Mark run as 'failed'
      const durationMs = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      const errorStack = error instanceof Error ? error.stack : undefined
      const errorType = error instanceof Error ? error.constructor.name : 'Error'

      await this.db
        .update(scheduleRuns)
        .set({
          status: 'failed',
          completed_at: new Date().toISOString(),
          duration_ms: durationMs,
          error_message: errorMessage,
          error_stack: errorStack,
          error_type: errorType,
        })
        .where({ id: runId })

      // Schedule retry if enabled
      if (schedule.retryEnabled && attemptNumber < schedule.maxRetries) {
        await this.scheduleRetry(runId, schedule, attemptNumber)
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
   * 6. Run agent conversation
   * 7. Mark run as 'completed' or 'failed'
   */
  private async executeAgentSchedule(
    schedule: Schedule & { execution: 'agent' },
    options: ExecuteOptions = {}
  ): Promise<ScheduleRun> {
    const startTime = Date.now()
    const triggeredBy = options.triggeredBy ?? 'cron'
    const attemptNumber = options.attemptNumber ?? 1
    const scheduledTime = options.scheduledTime ?? new Date()

    // Step 1: Create schedule_run record
    const runId = nanoid()
    await this.db.insert(scheduleRuns).values({
      id: runId,
      schedule_id: schedule.id,
      execution: 'agent',
      scheduled_time: scheduledTime.toISOString(),
      triggered_by: triggeredBy,
      attempt_number: attemptNumber,
      retry_of_run_id: options.retryOfRunId ?? null,
      started_at: new Date().toISOString(),
      status: 'running',
    })

    try {
      // Step 2: Create thread with sourceType='schedule'
      const threadTitle = schedule.threadTitleTemplate
        ? expandTemplate(schedule.threadTitleTemplate, schedule)
        : `Scheduled: ${schedule.name} - ${new Date().toISOString()}`

      const threadId = nanoid()
      await this.db.insert(threads).values({
        id: threadId,
        title: threadTitle,
        source_type: 'schedule',
        source_id: schedule.id,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })

      // Step 3: Update run with threadId
      await this.db.update(scheduleRuns).set({ thread_id: threadId }).where({ id: runId })

      // Step 4: Expand prompt template
      const expandedPrompt = expandTemplate(schedule.prompt, schedule)

      // Step 5: Filter and validate tools
      const filteredTools = this.filterTools(schedule.allowedTools)
      console.log(
        `[scheduler] Executing schedule ${schedule.id} with ${filteredTools.length} auto-approved tools:`,
        filteredTools.slice(0, 5).join(', ') + (filteredTools.length > 5 ? '...' : '')
      )

      // Validate required tools are available
      const availableTools = this.getWorkerTools()
      const missingPatterns = this.findMissingPatterns(schedule.allowedTools, availableTools)
      if (missingPatterns.length > 0) {
        console.error(
          `[scheduler] Schedule ${schedule.id} is missing required tools!`,
          `\n  Missing patterns: [${missingPatterns.join(', ')}]`,
          `\n  Available tools: [${availableTools.join(', ')}]`
        )
        throw new MissingToolsError(schedule.allowedTools, availableTools, missingPatterns)
      }

      // Step 6: Run agent conversation
      await this.runAgentConversation(threadId, filteredTools)

      // Step 7: Mark run as 'completed'
      const durationMs = Date.now() - startTime
      await this.db
        .update(scheduleRuns)
        .set({
          status: 'completed',
          completed_at: new Date().toISOString(),
          duration_ms: durationMs,
        })
        .where({ id: runId })

      // Return the completed run
      const [run] = await this.db.select().from(scheduleRuns).where({ id: runId })
      return this.mapScheduleRun(run!)
    } catch (error) {
      // Mark run as 'failed'
      const durationMs = Date.now() - startTime
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      const errorStack = error instanceof Error ? error.stack : undefined
      const errorType = error instanceof Error ? error.constructor.name : 'Error'

      await this.db
        .update(scheduleRuns)
        .set({
          status: 'failed',
          completed_at: new Date().toISOString(),
          duration_ms: durationMs,
          error_message: errorMessage,
          error_stack: errorStack,
          error_type: errorType,
        })
        .where({ id: runId })

      // Schedule retry if enabled
      const isMissingTools = error instanceof MissingToolsError
      const shouldRetry = schedule.retryEnabled && attemptNumber < schedule.maxRetries

      if (shouldRetry) {
        if (isMissingTools) {
          console.log(
            `[scheduler] Missing tools for schedule ${schedule.id} - will retry when workers come online`,
            `(attempt ${attemptNumber}/${schedule.maxRetries})`
          )
        }
        await this.scheduleRetry(runId, schedule, attemptNumber, isMissingTools)
      }

      // Return the failed run
      const [run] = await this.db.select().from(scheduleRuns).where({ id: runId })
      return this.mapScheduleRun(run!)
    }
  }

  /**
   * Filter tools based on allowedTools list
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
  private filterTools(allowedTools: string[]): string[] {
    const currentTools = this.getWorkerTools()

    if (!allowedTools || allowedTools.length === 0) {
      return currentTools
    }

    const filtered: string[] = []
    for (const toolName of currentTools) {
      for (const pattern of allowedTools) {
        if (this.matchesPattern(toolName, pattern)) {
          filtered.push(toolName)
          break
        }
      }
    }

    return filtered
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
   */
  private findMissingPatterns(patterns: string[], availableTools: string[]): string[] {
    if (!patterns || patterns.length === 0) {
      return []
    }

    const missing: string[] = []
    for (const pattern of patterns) {
      const hasMatch = availableTools.some((toolName) => this.matchesPattern(toolName, pattern))
      if (!hasMatch) {
        missing.push(pattern)
      }
    }

    return missing
  }

  /**
   * Schedule a retry with exponential backoff
   */
  private async scheduleRetry(
    runId: string,
    schedule: Schedule,
    attemptNumber: number,
    isMissingTools = false
  ): Promise<void> {
    const nextAttempt = attemptNumber + 1
    const baseDelay = isMissingTools
      ? Math.max(schedule.retryDelayMs, 5 * 60 * 1000) // At least 5 minutes for missing tools
      : schedule.retryDelayMs

    const delay = this.calculateRetryDelay(attemptNumber, schedule, baseDelay)
    const delayFormatted =
      delay >= 60000 ? `${Math.round(delay / 60000)}m` : `${Math.round(delay / 1000)}s`

    console.log(
      `[scheduler] Scheduling retry for run ${runId} (attempt ${nextAttempt}/${schedule.maxRetries}) in ${delayFormatted}`,
      isMissingTools ? '(waiting for workers)' : ''
    )

    // Schedule retry (fire-and-forget)
    setTimeout(async () => {
      try {
        await this.execute(schedule, {
          triggeredBy: 'retry',
          attemptNumber: nextAttempt,
          retryOfRunId: runId,
          scheduledTime: new Date(),
        })
      } catch (error) {
        console.error(`[scheduler] Retry failed for run ${runId} (attempt ${nextAttempt}):`, error)
      }
    }, delay)
  }

  /**
   * Calculate retry delay with exponential backoff
   */
  private calculateRetryDelay(
    attemptNumber: number,
    schedule: Schedule,
    baseDelay?: number
  ): number {
    const delay = baseDelay ?? schedule.retryDelayMs
    const multiplier = schedule.retryBackoffMultiplier
    const exponent = attemptNumber - 1
    return Math.floor(delay * Math.pow(multiplier, exponent))
  }

  /**
   * Map database row to ScheduleRun type
   */
  private mapScheduleRun(row: {
    readonly id: string
    readonly schedule_id: string
    readonly execution: string | null
    readonly thread_id: string | null
    readonly result: unknown
    readonly started_at: string
    readonly completed_at: string | null
    readonly duration_ms: number | null
    readonly status: string
    readonly error_type: string | null
    readonly error_message: string | null
    readonly error_stack: string | null
    readonly attempt_number: number
    readonly retry_of_run_id: string | null
    readonly triggered_by: string
    readonly scheduled_time: string
  }): ScheduleRun {
    return {
      id: row.id,
      scheduleId: row.schedule_id,
      execution: (row.execution as 'agent' | 'function') || 'agent',
      threadId: row.thread_id,
      result: row.result ? JSON.stringify(row.result) : null,
      startedAt: new Date(row.started_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : null,
      durationMs: row.duration_ms,
      status: row.status as 'running' | 'completed' | 'failed' | 'timed_out',
      errorType: row.error_type,
      errorMessage: row.error_message,
      errorStack: row.error_stack,
      attemptNumber: row.attempt_number,
      retryOfRunId: row.retry_of_run_id,
      triggeredBy: row.triggered_by as 'cron' | 'manual' | 'retry',
      scheduledTime: new Date(row.scheduled_time),
    }
  }
}
