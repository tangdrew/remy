/**
 * Database queries for schedules
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 */

import type { Schedule } from '@remy/core'
import { stateSchema, type ScheduleState } from '@remy/core/state/schema'
import { generateScheduleId } from '@remy/core/utils'
import { eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { outbox, schedules } from '../drizzle-schema'

/**
 * Database row type for schedules (snake_case)
 */
interface ScheduleRow {
  id: string
  name: string
  type: string
  cron: string
  run_at: string | null
  enabled: boolean
  prompt: string
  thread_title_template: string | null
  allowed_tools: string | null
  timezone: string
  next_run_at: string | null
  last_run_at: string | null
  retry_enabled: boolean
  max_retries: number
  retry_delay_ms: number
  retry_backoff_multiplier: number
  created_at: string
}

/**
 * Convert database row to Schedule type
 */
function rowToSchedule(row: ScheduleRow): Schedule {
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
 * Global database instance
 */
let _globalDb: HubDatabase | null = null

/**
 * Set the database instance
 */
export function setSchedulesDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Database not initialized. Call setSchedulesDatabase() first.')
  }
  return _globalDb
}

/**
 * Create input type for schedules
 */
export interface CreateScheduleInput {
  id?: string
  name: string
  type?: 'recurring' | 'once'
  cron?: string
  runAt?: Date
  enabled?: boolean
  prompt: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  timezone?: string
  nextRunAt?: Date | null
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Update input type for schedules
 */
export interface UpdateScheduleInput {
  name?: string
  type?: 'recurring' | 'once'
  cron?: string
  runAt?: Date
  enabled?: boolean
  prompt?: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  timezone?: string
  nextRunAt?: Date | null
  lastRunAt?: Date | null
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Create a new schedule
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function createSchedule(input: CreateScheduleInput): Promise<Schedule> {
  const db = getDb()
  const id = input.id || generateScheduleId()
  const now = new Date().toISOString()

  const scheduleType = input.type ?? 'recurring'

  // For one-time schedules, set nextRunAt from runAt if not explicitly provided
  let nextRunAt: string | null = null
  if (input.nextRunAt) {
    nextRunAt = input.nextRunAt.toISOString()
  } else if (scheduleType === 'once' && input.runAt) {
    nextRunAt = input.runAt.toISOString()
  }

  const scheduleData: ScheduleRow = {
    id,
    name: input.name,
    type: scheduleType,
    cron: scheduleType === 'recurring' ? (input.cron ?? '0 0 * * *') : '', // Empty string for one-time schedules
    run_at: scheduleType === 'once' && input.runAt ? input.runAt.toISOString() : null,
    enabled: input.enabled ?? true,
    prompt: input.prompt,
    thread_title_template: input.threadTitleTemplate ?? null,
    allowed_tools: input.allowedTools ? JSON.stringify(input.allowedTools) : null,
    timezone: input.timezone ?? 'UTC',
    next_run_at: nextRunAt,
    last_run_at: null,
    retry_enabled: input.retryEnabled ?? false,
    max_retries: input.maxRetries ?? 3,
    retry_delay_ms: input.retryDelayMs ?? 60000,
    retry_backoff_multiplier: input.retryBackoffMultiplier ?? 2.0,
    created_at: now,
  }

  // Transaction: insert schedule + outbox event
  const result = db.transaction((tx) => {
    // Insert schedule
    tx.insert(schedules).values(scheduleData).run()

    // Create State Protocol event (using snake_case for state schema)
    const event = stateSchema.schedules.insert({
      value: {
        id: scheduleData.id,
        name: scheduleData.name,
        type: scheduleData.type as 'recurring' | 'once',
        cron: scheduleData.cron || null, // Convert empty string to null for state
        run_at: scheduleData.run_at,
        enabled: scheduleData.enabled,
        prompt: scheduleData.prompt,
        thread_title_template: scheduleData.thread_title_template,
        allowed_tools: scheduleData.allowed_tools,
        timezone: scheduleData.timezone,
        next_run_at: scheduleData.next_run_at,
        last_run_at: scheduleData.last_run_at,
        retry_enabled: scheduleData.retry_enabled,
        max_retries: scheduleData.max_retries,
        retry_delay_ms: scheduleData.retry_delay_ms,
        retry_backoff_multiplier: scheduleData.retry_backoff_multiplier,
        created_at: scheduleData.created_at,
      },
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return scheduleData
  })

  return rowToSchedule(result)
}

/**
 * Get a schedule by ID
 */
export function getSchedule(id: string): Schedule | null {
  const db = getDb()
  const row = db.select().from(schedules).where(eq(schedules.id, id)).get()
  return row ? rowToSchedule(row) : null
}

/**
 * List all schedules
 */
export function listSchedules(): Schedule[] {
  const db = getDb()
  const rows = db.select().from(schedules).all()
  return rows.map(rowToSchedule)
}

/**
 * Update a schedule
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function updateSchedule(
  id: string,
  input: UpdateScheduleInput
): Promise<Schedule | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing schedule
    return getSchedule(id)
  }

  // Transaction: update schedule + outbox event
  const result = db.transaction((tx) => {
    // Get current schedule
    const current = tx.select().from(schedules).where(eq(schedules.id, id)).get()
    if (!current) {
      return null
    }

    // Build update object
    const updates: Record<string, unknown> = {}
    if (input.name !== undefined) updates.name = input.name
    if (input.type !== undefined) updates.type = input.type
    if (input.cron !== undefined) updates.cron = input.cron
    if (input.runAt !== undefined) updates.run_at = input.runAt.toISOString()
    if (input.enabled !== undefined) updates.enabled = input.enabled
    if (input.prompt !== undefined) updates.prompt = input.prompt
    if (input.threadTitleTemplate !== undefined)
      updates.thread_title_template = input.threadTitleTemplate
    if (input.allowedTools !== undefined) updates.allowed_tools = JSON.stringify(input.allowedTools)
    if (input.timezone !== undefined) updates.timezone = input.timezone
    if (input.nextRunAt !== undefined)
      updates.next_run_at = input.nextRunAt ? input.nextRunAt.toISOString() : null
    if (input.lastRunAt !== undefined)
      updates.last_run_at = input.lastRunAt ? input.lastRunAt.toISOString() : null
    if (input.retryEnabled !== undefined) updates.retry_enabled = input.retryEnabled
    if (input.maxRetries !== undefined) updates.max_retries = input.maxRetries
    if (input.retryDelayMs !== undefined) updates.retry_delay_ms = input.retryDelayMs
    if (input.retryBackoffMultiplier !== undefined)
      updates.retry_backoff_multiplier = input.retryBackoffMultiplier

    // Update schedule
    tx.update(schedules).set(updates).where(eq(schedules.id, id)).run()

    // Get updated schedule
    const updated = tx.select().from(schedules).where(eq(schedules.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated schedule')
    }

    // Create State Protocol event (converting cron to nullable)
    const event = stateSchema.schedules.update({
      value: {
        ...updated,
        cron: updated.cron || null,
      },
      oldValue: {
        ...current,
        cron: current.cron || null,
      },
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return updated
  })

  return result ? rowToSchedule(result) : null
}

/**
 * Delete a schedule
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function deleteSchedule(id: string): Promise<boolean> {
  const db = getDb()

  // Transaction: delete schedule + outbox event
  const result = db.transaction((tx) => {
    // Get current schedule
    const current = tx.select().from(schedules).where(eq(schedules.id, id)).get()
    if (!current) {
      return false
    }

    // Delete schedule
    tx.delete(schedules).where(eq(schedules.id, id)).run()

    // Create State Protocol event (converting cron to nullable)
    const event = stateSchema.schedules.delete({
      oldValue: {
        ...current,
        cron: current.cron || null,
      },
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return true
  })

  return result
}
