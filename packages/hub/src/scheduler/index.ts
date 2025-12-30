/**
 * Scheduler - manages cron-based scheduled tasks
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 * Events are published using State Protocol format via stateSchema helpers.
 */

import { stateSchema, type ScheduleState } from '@remy/core/state/schema'
import type { Schedule } from '@remy/core/types'
import { eq } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client.js'
import { outbox, schedules } from '../db/drizzle-schema.js'
import { expandTemplate, getNextRunTime } from './cron.js'

/** Stream name for state events */
const STATE_STREAM = 'state:default'

export interface SchedulerOptions {
  /**
   * How often to check for due schedules (in milliseconds)
   * Default: 60000 (1 minute)
   */
  tickInterval?: number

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
  readonly prompt: string
  readonly thread_title_template: string | null
  readonly allowed_tools: string | null
  readonly timezone: string
  readonly next_run_at: string | null
  readonly last_run_at: string | null
  readonly retry_enabled: boolean
  readonly max_retries: number
  readonly retry_delay_ms: number
  readonly retry_backoff_multiplier: number
  readonly created_at: string
}): Schedule {
  const base = {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    prompt: row.prompt,
    threadTitleTemplate: row.thread_title_template,
    allowedTools: row.allowed_tools ? JSON.parse(row.allowed_tools) : [],
    timezone: row.timezone,
    nextRunAt: row.next_run_at ? new Date(row.next_run_at) : null,
    lastRunAt: row.last_run_at ? new Date(row.last_run_at) : null,
    retryEnabled: row.retry_enabled,
    maxRetries: row.max_retries,
    retryDelayMs: row.retry_delay_ms,
    retryBackoffMultiplier: row.retry_backoff_multiplier,
    createdAt: new Date(row.created_at),
  }

  if (row.type === 'once') {
    return {
      ...base,
      type: 'once',
      runAt: row.run_at ? new Date(row.run_at) : new Date(),
    }
  }

  return {
    ...base,
    type: 'recurring',
    cron: row.cron || '0 0 * * *', // Default cron if empty
  }
}

/**
 * Scheduler manages cron-based scheduled tasks
 *
 * Responsibilities:
 * - Periodically check for schedules that are due to run
 * - Trigger callbacks when schedules are due
 * - Update next_run_at timestamps after execution
 */
export class Scheduler {
  private db: HubDatabase
  private running = false
  private tickInterval: number
  private intervalId: NodeJS.Timeout | null = null
  private onScheduleTrigger?: (schedule: Schedule) => Promise<void>

  constructor(db: HubDatabase, options: SchedulerOptions = {}) {
    this.db = db
    this.tickInterval = options.tickInterval || 60000 // 1 minute default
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

    // Run first tick immediately
    this.tick().catch((error) => {
      console.error('Scheduler tick error:', error)
    })

    // Then run on interval
    this.intervalId = setInterval(() => {
      this.tick().catch((error) => {
        console.error('Scheduler tick error:', error)
      })
    }, this.tickInterval)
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
  }

  /**
   * Perform one scheduler tick
   * - Finds all enabled schedules that are due to run
   * - Triggers callback for each
   * - Updates next_run_at for each
   */
  async tick(): Promise<void> {
    if (!this.running) {
      return
    }

    const now = new Date()
    const nowIso = now.toISOString()

    // Find all enabled schedules
    const allSchedules = this.db.select().from(schedules).where(eq(schedules.enabled, true)).all()

    // Filter to those that are due (next_run_at is null or in the past)
    const dueSchedules = allSchedules.filter((row) => {
      if (!row.next_run_at) return true
      return row.next_run_at <= nowIso
    })

    // Process each due schedule
    for (const row of dueSchedules) {
      try {
        const schedule = mapScheduleRow(row)
        await this.processSchedule(schedule)
      } catch (error) {
        console.error(`Error processing schedule ${row.id}:`, error)
        // Continue with other schedules even if one fails
      }
    }
  }

  /**
   * Process a single schedule
   * - Updates next_run_at FIRST (to prevent race conditions with concurrent ticks)
   * - Then triggers the callback (fire-and-forget for long-running tasks)
   *
   * IMPORTANT: next_run_at must be updated BEFORE triggering the callback
   * because the callback (agent execution) can take 60+ seconds, and we don't
   * want the next scheduler tick to see this schedule as "due" again.
   */
  private async processSchedule(schedule: Schedule): Promise<void> {
    const now = new Date()

    // Get current schedule state for update event
    const existing = this.db.select().from(schedules).where(eq(schedules.id, schedule.id)).get()
    if (!existing) {
      throw new Error(`Schedule ${schedule.id} not found`)
    }

    // Build old state for update event
    const oldScheduleState: ScheduleState = {
      id: existing.id,
      name: existing.name,
      type: existing.type as 'recurring' | 'once',
      cron: existing.cron || null,
      run_at: existing.run_at,
      enabled: existing.enabled,
      prompt: existing.prompt,
      thread_title_template: existing.thread_title_template,
      allowed_tools: existing.allowed_tools,
      timezone: existing.timezone,
      next_run_at: existing.next_run_at,
      last_run_at: existing.last_run_at,
      retry_enabled: existing.retry_enabled,
      max_retries: existing.max_retries,
      retry_delay_ms: existing.retry_delay_ms,
      retry_backoff_multiplier: existing.retry_backoff_multiplier,
      created_at: existing.created_at,
    }

    // STEP 1: Update next_run_at BEFORE triggering callback
    // This prevents race conditions where the next tick sees this schedule as still "due"
    if (schedule.type === 'recurring') {
      // Calculate next run time for recurring schedules
      const nextRunAt = getNextRunTime(schedule.cron, now, schedule.timezone)
      if (!nextRunAt) {
        throw new Error(`Cannot calculate next run time for recurring schedule ${schedule.id}`)
      }

      // Update schedule with next run time BEFORE triggering
      this.db.transaction((tx) => {
        tx.update(schedules)
          .set({
            last_run_at: now.toISOString(),
            next_run_at: nextRunAt.toISOString(),
          })
          .where(eq(schedules.id, schedule.id))
          .run()

        // Create State Protocol update event
        const newScheduleState: ScheduleState = {
          ...oldScheduleState,
          last_run_at: now.toISOString(),
          next_run_at: nextRunAt.toISOString(),
        }

        const stateEvent = stateSchema.schedules.update({
          value: newScheduleState,
          oldValue: oldScheduleState,
        })

        tx.insert(outbox)
          .values({
            stream_name: STATE_STREAM,
            event_json: JSON.stringify(stateEvent),
          })
          .run()
      })
    } else {
      // One-time schedule: disable BEFORE execution to prevent re-triggering
      this.db.transaction((tx) => {
        tx.update(schedules)
          .set({
            last_run_at: now.toISOString(),
            next_run_at: null, // No next run
            enabled: false, // Disable before execution
          })
          .where(eq(schedules.id, schedule.id))
          .run()

        // Create State Protocol update event
        const newScheduleState: ScheduleState = {
          ...oldScheduleState,
          last_run_at: now.toISOString(),
          next_run_at: null,
          enabled: false,
        }

        const stateEvent = stateSchema.schedules.update({
          value: newScheduleState,
          oldValue: oldScheduleState,
        })

        tx.insert(outbox)
          .values({
            stream_name: STATE_STREAM,
            event_json: JSON.stringify(stateEvent),
          })
          .run()
      })

      console.log(`One-time schedule ${schedule.id} (${schedule.name}) disabled before execution`)
    }

    // STEP 2: Trigger the callback (fire-and-forget for long-running tasks)
    // The callback runs asynchronously and won't block the scheduler
    if (this.onScheduleTrigger) {
      // Fire-and-forget: don't await the callback to avoid blocking the scheduler
      // The executor handles its own error logging and status updates
      this.onScheduleTrigger(schedule).catch((error) => {
        console.error(`Failed to execute schedule ${schedule.id} (${schedule.name}):`, error)
      })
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
 * Helper function to create a thread from a schedule
 * Expands template variables in the thread title
 */
export function createThreadFromSchedule(schedule: Schedule): {
  title: string
  prompt: string
  allowedTools: string[]
} {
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

// Re-export ScheduleExecutor
export {
  ScheduleExecutor,
  type ScheduleExecutorOptions,
  type ExecuteScheduleOptions,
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
