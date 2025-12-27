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
  cron: string
  enabled: boolean
  prompt: string
  thread_title_template: string | null
  allowed_tools: string | null
  next_run_at: string | null
  last_run_at: string | null
  created_at: string
}

/**
 * Convert database row to Schedule type
 */
function rowToSchedule(row: ScheduleRow): Schedule {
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
  cron: string
  enabled?: boolean
  prompt: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  nextRunAt?: Date | null
}

/**
 * Update input type for schedules
 */
export interface UpdateScheduleInput {
  name?: string
  cron?: string
  enabled?: boolean
  prompt?: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  nextRunAt?: Date | null
  lastRunAt?: Date | null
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

  const scheduleData: ScheduleRow = {
    id,
    name: input.name,
    cron: input.cron,
    enabled: input.enabled ?? true,
    prompt: input.prompt,
    thread_title_template: input.threadTitleTemplate ?? null,
    allowed_tools: input.allowedTools ? JSON.stringify(input.allowedTools) : null,
    next_run_at: input.nextRunAt ? input.nextRunAt.toISOString() : null,
    last_run_at: null,
    created_at: now,
  }

  // Transaction: insert schedule + outbox event
  const result = db.transaction((tx) => {
    // Insert schedule
    tx.insert(schedules).values(scheduleData).run()

    // Create State Protocol event
    const stateData: ScheduleState = {
      id: scheduleData.id,
      name: scheduleData.name,
      cron: scheduleData.cron,
      enabled: scheduleData.enabled,
      prompt: scheduleData.prompt,
      thread_title_template: scheduleData.thread_title_template,
      allowed_tools: scheduleData.allowed_tools,
      next_run_at: scheduleData.next_run_at,
      last_run_at: scheduleData.last_run_at,
      created_at: scheduleData.created_at,
    }

    const event = stateSchema.schedules.insert({
      value: stateData,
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
    const updates: Partial<ScheduleRow> = {}
    if (input.name !== undefined) updates.name = input.name
    if (input.cron !== undefined) updates.cron = input.cron
    if (input.enabled !== undefined) updates.enabled = input.enabled
    if (input.prompt !== undefined) updates.prompt = input.prompt
    if (input.threadTitleTemplate !== undefined)
      updates.thread_title_template = input.threadTitleTemplate
    if (input.allowedTools !== undefined) updates.allowed_tools = JSON.stringify(input.allowedTools)
    if (input.nextRunAt !== undefined)
      updates.next_run_at = input.nextRunAt ? input.nextRunAt.toISOString() : null
    if (input.lastRunAt !== undefined)
      updates.last_run_at = input.lastRunAt ? input.lastRunAt.toISOString() : null

    // Update schedule
    tx.update(schedules).set(updates).where(eq(schedules.id, id)).run()

    // Get updated schedule
    const updated = tx.select().from(schedules).where(eq(schedules.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated schedule')
    }

    // Create State Protocol event
    const event = stateSchema.schedules.update({
      value: updated,
      oldValue: current,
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

    // Create State Protocol event
    const event = stateSchema.schedules.delete({
      oldValue: current,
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
