/**
 * Scheduler - manages cron-based scheduled tasks
 *
 * Uses Drizzle ORM with Postgres.
 */

import type { Schedule } from '@remy/core/types'
import { and, eq, isNotNull, isNull, lt, lte } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import type { HubDatabase } from '../db/drizzle-client.js'
import { schedules } from '../db/drizzle-schema.js'
import { expandTemplate, getNextRunTime } from './cron.js'

export interface SchedulerOptions {
  /**
   * Poll interval in milliseconds (default: 5000 = 5 seconds)
   */
  pollInterval?: number

  /**
   * Lock timeout in milliseconds (default: 300000 = 5 minutes)
   */
  lockTimeout?: number

  /**
   * Callback when a schedule is triggered
   */
  onScheduleTrigger?: (schedule: Schedule) => Promise<void>
}

/**
 * Map database row to Schedule type
 */
function mapScheduleRow(row: {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly cron: string
  readonly run_at: string | null
  readonly enabled: boolean
  readonly execution: string | null
  readonly prompt: string
  readonly thread_title_template: string | null
  readonly allowed_tools: unknown
  readonly function: string | null
  readonly function_config: unknown
  readonly timezone: string
  readonly next_run_at: string | null
  readonly last_run_at: string | null
  readonly retry_enabled: boolean
  readonly max_retries: number
  readonly retry_delay_ms: number
  readonly retry_backoff_multiplier: number
  readonly created_at: string
}): Schedule {
  const execution = (row.execution as 'agent' | 'function') || 'agent'

  // Base fields shared by all schedules
  const base = {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    timezone: row.timezone,
    nextRunAt: row.next_run_at ? new Date(row.next_run_at) : null,
    lastRunAt: row.last_run_at ? new Date(row.last_run_at) : null,
    retryEnabled: row.retry_enabled,
    maxRetries: row.max_retries,
    retryDelayMs: row.retry_delay_ms,
    retryBackoffMultiplier: row.retry_backoff_multiplier,
    createdAt: new Date(row.created_at),
  }

  // Execution-specific fields
  const executionFields =
    execution === 'function'
      ? {
          execution: 'function' as const,
          function: row.function!,
          config: row.function_config as Record<string, unknown> | undefined,
        }
      : {
          execution: 'agent' as const,
          prompt: row.prompt,
          threadTitleTemplate: row.thread_title_template,
          allowedTools: Array.isArray(row.allowed_tools) ? row.allowed_tools : [],
        }

  // Type-specific fields (timing)
  if (row.type === 'once') {
    return {
      ...base,
      ...executionFields,
      type: 'once',
      runAt: row.run_at ? new Date(row.run_at) : new Date(),
    } as Schedule
  }

  return {
    ...base,
    ...executionFields,
    type: 'recurring',
    cron: row.cron || '0 0 * * *', // Default cron if empty
  } as Schedule
}

/**
 * Scheduler manages cron-based scheduled tasks
 *
 * Responsibilities:
 * - Periodically check for schedules that are due to run
 * - Trigger callbacks when schedules are due
 * - Update next_run_at timestamps after execution
 * - Use atomic locking to prevent duplicate executions
 */
export class Scheduler {
  private db: HubDatabase
  public readonly instanceId: string
  private running = false
  private pollInterval: number
  private lockTimeout: number
  private intervalId: NodeJS.Timeout | null = null
  private onScheduleTrigger?: (schedule: Schedule) => Promise<void>

  constructor(db: HubDatabase, options: SchedulerOptions = {}) {
    this.db = db
    this.instanceId = `hub_${nanoid(8)}` // Unique per process
    this.pollInterval = options.pollInterval ?? 5000 // 5 seconds default
    this.lockTimeout = options.lockTimeout ?? 300000 // 5 minutes default
    this.onScheduleTrigger = options.onScheduleTrigger
  }

  /**
   * Start the scheduler
   * Begins periodic checking for due schedules
   */
  start(): void {
    if (this.running) {
      return
    }

    this.running = true

    console.log(
      `[scheduler] Starting with instanceId=${this.instanceId}, pollInterval=${this.pollInterval}ms`
    )

    // Run first tick immediately
    this.tick().catch((error) => {
      console.error('Scheduler tick error:', error)
    })

    // Then run on interval
    this.intervalId = setInterval(() => {
      this.tick().catch((error) => {
        console.error('Scheduler tick error:', error)
      })
    }, this.pollInterval)
  }

  /**
   * Stop the scheduler
   * Stops periodic checking
   */
  stop(): void {
    if (!this.running) {
      return
    }

    this.running = false

    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }

    // Release any locks held by this instance
    this.releaseAllLocks().catch((error) => {
      console.error('[scheduler] Failed to release locks on shutdown:', error)
    })
    console.log(`[scheduler] Stopped`)
  }

  /**
   * Perform one scheduler tick
   * - Cleans up stale locks
   * - Claims and executes due schedules atomically
   */
  private async tick(): Promise<void> {
    if (!this.running) {
      return
    }

    try {
      // Step 1: Clean up stale locks from crashed processes
      await this.cleanupStaleLocks()

      // Step 2: Try to claim and execute due schedules
      // Process multiple schedules per tick if several are due
      while (true) {
        const claimed = await this.tryClaimNextDue()
        if (claimed === null) break
        this.executeSchedule(claimed) // Fire-and-forget
      }
    } catch (error) {
      console.error('[scheduler] Tick error:', error)
    }
  }

  /**
   * Atomically claim the next due schedule.
   * Returns null if no schedules are due or all are locked.
   */
  private async tryClaimNextDue(): Promise<Schedule | null> {
    const now = new Date()
    const nowIso = now.toISOString()

    return await this.db.transaction(async (tx) => {
      // Find a due, unlocked schedule
      const [due] = await tx
        .select()
        .from(schedules)
        .where(
          and(
            eq(schedules.enabled, true),
            lte(schedules.next_run_at, nowIso),
            isNull(schedules.locked_by)
          )
        )
        .orderBy(schedules.next_run_at) // Oldest first
        .limit(1)

      if (!due) return null

      // Calculate next run time before claiming
      const schedule = mapScheduleRow(due)
      const nextRunAt =
        schedule.type === 'recurring' ? getNextRunTime(schedule.cron, now, schedule.timezone) : null

      // Atomically claim it and update next_run_at
      await tx
        .update(schedules)
        .set({
          locked_by: this.instanceId,
          locked_at: nowIso,
          next_run_at: nextRunAt?.toISOString() ?? null,
          last_run_at: nowIso,
          // Disable one-time schedules
          enabled: schedule.type === 'recurring' ? true : false,
        })
        .where(eq(schedules.id, due.id))

      return schedule
    })
  }

  /**
   * Execute a claimed schedule (fire-and-forget).
   * Releases the lock when complete.
   */
  private executeSchedule(schedule: Schedule): void {
    if (!this.onScheduleTrigger) {
      this.releaseLock(schedule.id).catch((error) => {
        console.error(`[scheduler] Failed to release lock for ${schedule.id}:`, error)
      })
      return
    }

    // Fire-and-forget - don't await
    this.onScheduleTrigger(schedule)
      .catch((error) => {
        console.error(`[scheduler] Execution failed for ${schedule.id}:`, error)
      })
      .finally(() => {
        this.releaseLock(schedule.id).catch((error) => {
          console.error(`[scheduler] Failed to release lock for ${schedule.id}:`, error)
        })
      })
  }

  /**
   * Release lock on a specific schedule
   */
  private async releaseLock(scheduleId: string): Promise<void> {
    await this.db
      .update(schedules)
      .set({ locked_by: null, locked_at: null })
      .where(
        and(
          eq(schedules.id, scheduleId),
          eq(schedules.locked_by, this.instanceId) // Only release our own lock
        )
      )
  }

  /**
   * Release all locks held by this instance (on shutdown)
   */
  private async releaseAllLocks(): Promise<void> {
    await this.db
      .update(schedules)
      .set({ locked_by: null, locked_at: null })
      .where(eq(schedules.locked_by, this.instanceId))
  }

  /**
   * Clean up locks from crashed processes.
   * Any lock older than lockTimeout is considered stale.
   */
  private async cleanupStaleLocks(): Promise<void> {
    const staleThreshold = new Date(Date.now() - this.lockTimeout).toISOString()

    const result = await this.db
      .update(schedules)
      .set({ locked_by: null, locked_at: null })
      .where(and(isNotNull(schedules.locked_by), lt(schedules.locked_at, staleThreshold)))
      .returning({ id: schedules.id })

    if (result.length > 0) {
      console.log(`[scheduler] Cleaned up ${result.length} stale lock(s)`)
    }
  }

  /**
   * Check if scheduler is running
   */
  isRunning(): boolean {
    return this.running
  }
}

/**
 * Helper function to create a thread from an agent schedule
 * Expands template variables in the thread title
 *
 * @throws Error if called with a function schedule
 */
export function createThreadFromSchedule(schedule: Schedule): {
  title: string
  prompt: string
  allowedTools: string[]
} {
  if (schedule.execution === 'function') {
    throw new Error('createThreadFromSchedule can only be used with agent schedules')
  }

  const title = schedule.threadTitleTemplate
    ? expandTemplate(schedule.threadTitleTemplate, schedule)
    : `Scheduled: ${schedule.name} - ${new Date().toISOString()}`

  return {
    title,
    prompt: schedule.prompt,
    allowedTools: schedule.allowedTools,
  }
}

// Re-export cron utilities
export { expandTemplate, getNextRunTime } from './cron.js'

// Re-export ScheduleExecutor and related types
export {
  ScheduleExecutor,
  MissingToolsError,
  type ScheduleExecutorOptions,
  type ExecuteOptions,
} from './executor.js'

// Re-export schedule loader and sync
export {
  loadScheduleFiles,
  parseScheduleFile,
  getDefaultSchedulesDir,
  ensureSchedulesDir,
  type ScheduleFile,
} from './loader.js'

export { syncSchedulesToDatabase, type SyncOptions, type SyncResult } from './sync.js'

// Re-export function registry and built-in functions
export {
  FunctionRegistry,
  functionRegistry,
  type ScheduledFunction,
} from './function-registry.js'

export {
  registerBuiltinFunctions,
  setFunctionContext,
  type PluginConfigs,
} from './functions/index.js'
