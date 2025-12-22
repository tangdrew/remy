/**
 * Scheduler - manages cron-based scheduled tasks
 */

import type { Schedule } from '@remy/core/types'
import type { Store } from '../db/client.js'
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
    this.store = db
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

    // Find all enabled schedules where next_run_at is null or in the past
    const result = await this.store.query<Schedule>(
      `
      SELECT 
        id, name, cron, enabled, prompt, 
        thread_title_template as "threadTitleTemplate",
        allowed_tools as "allowedTools",
        next_run_at as "nextRunAt",
        last_run_at as "lastRunAt",
        created_at as "createdAt"
      FROM schedules
      WHERE enabled = true
        AND (next_run_at IS NULL OR next_run_at <= $1)
      ORDER BY next_run_at ASC NULLS FIRST
    `,
      [now]
    )

    const dueSchedules = result.rows

    // Process each due schedule
    for (const schedule of dueSchedules) {
      try {
        await this.processSchedule(schedule)
      } catch (error) {
        console.error(`Error processing schedule ${schedule.id}:`, error)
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
      await this.store.query(
        `
        UPDATE schedules
        SET 
          last_run_at = $1,
          next_run_at = $2
        WHERE id = $3
      `,
        [now, nextRunAt, schedule.id]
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
