/**
 * Scheduler - manages cron-based scheduled tasks
 */

import type { Schedule } from '@remy/core/types'
import type { Store } from '../db/client.js'
import { commitWithSync, events, tables } from '../db/client.js'
import { expandTemplate, getNextRunTime } from './cron.js'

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
  readonly cron: string
  readonly enabled: boolean
  readonly prompt: string
  readonly thread_title_template: string | null
  readonly allowed_tools: string | null
  readonly next_run_at: string | null
  readonly last_run_at: string | null
  readonly created_at: string
}): Schedule {
  return {
    id: row.id,
    name: row.name,
    cron: row.cron,
    enabled: row.enabled,
    prompt: row.prompt,
    threadTitleTemplate: row.thread_title_template,
    allowedTools: row.allowed_tools ? JSON.parse(row.allowed_tools) : [],
    nextRunAt: row.next_run_at ? new Date(row.next_run_at) : null,
    lastRunAt: row.last_run_at ? new Date(row.last_run_at) : null,
    createdAt: new Date(row.created_at),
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
  private store: Store
  private running = false
  private tickInterval: number
  private intervalId: NodeJS.Timeout | null = null
  private onScheduleTrigger?: (schedule: Schedule) => Promise<void>

  constructor(store: Store, options: SchedulerOptions = {}) {
    this.store = store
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

    // Find all enabled schedules - we'll filter in memory since LiveStore
    // doesn't support complex WHERE clauses
    const allSchedules = this.store.query(tables.schedules.where({ enabled: true }))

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
   * - Triggers the callback
   * - Calculates next run time
   * - Updates database
   */
  private async processSchedule(schedule: Schedule): Promise<void> {
    const now = new Date()

    try {
      // Trigger the callback if provided
      if (this.onScheduleTrigger) {
        await this.onScheduleTrigger(schedule)
      }

      // Calculate next run time
      const nextRunAt = getNextRunTime(schedule.cron, now)

      // Update schedule in database
      await commitWithSync(
        this.store,
        events.scheduleUpdated({
          id: schedule.id,
          last_run_at: now.toISOString(),
          next_run_at: nextRunAt.toISOString(),
        })
      )
    } catch (error) {
      console.error(`Failed to process schedule ${schedule.id} (${schedule.name}):`, error)
      throw error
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
