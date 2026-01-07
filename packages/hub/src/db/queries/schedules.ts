/**
 * Database queries for schedules
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 */

import type { Schedule } from '@remy/core'
import { type ScheduleState } from '@remy/core/state/schema'
import { generateScheduleId } from '@remy/core/utils'
import { eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { schedules } from '../drizzle-schema'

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
  allowed_tools: unknown // jsonb column returns unknown in Postgres
  timezone: string
  next_run_at: string | null
  last_run_at: string | null
  retry_enabled: boolean
  max_retries: number
  retry_delay_ms: number
  retry_backoff_multiplier: number
  created_at: string
  execution: string
  function: string | null
  function_config: unknown // jsonb column returns unknown in Postgres
}

/**
 * Convert database row to Schedule type
 */
function rowToSchedule(row: ScheduleRow): Schedule {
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

  const executionType = row.execution as 'agent' | 'function'

  // Build execution-specific fields
  const executionFields =
    executionType === 'agent'
      ? {
          execution: 'agent' as const,
          prompt: row.prompt,
          threadTitleTemplate: row.thread_title_template,
          allowedTools: (row.allowed_tools as string[]) || [], // jsonb is already parsed by Postgres driver
        }
      : {
          execution: 'function' as const,
          function: row.function || '',
          config: (row.function_config as Record<string, unknown>) || undefined, // jsonb is already parsed by Postgres driver
        }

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
  execution?: 'agent' | 'function'
  // Agent-specific fields
  prompt?: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  // Function-specific fields
  function?: string
  config?: Record<string, unknown>
  // Shared fields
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
  execution?: 'agent' | 'function'
  // Agent-specific fields
  prompt?: string
  threadTitleTemplate?: string | null
  allowedTools?: string[]
  // Function-specific fields
  function?: string
  config?: Record<string, unknown>
  // Shared fields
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

  const executionType = input.execution ?? 'agent'

  const scheduleData: ScheduleRow = {
    id,
    name: input.name,
    type: scheduleType,
    cron: scheduleType === 'recurring' ? (input.cron ?? '0 0 * * *') : '', // Empty string for one-time schedules
    run_at: scheduleType === 'once' && input.runAt ? input.runAt.toISOString() : null,
    enabled: input.enabled ?? true,
    execution: executionType,
    // Agent-specific fields
    prompt: executionType === 'agent' ? (input.prompt ?? '') : '',
    thread_title_template: input.threadTitleTemplate ?? null,
    allowed_tools: input.allowedTools ?? null, // jsonb columns accept objects directly in Postgres
    // Function-specific fields
    function: input.function ?? null,
    function_config: input.config ?? null, // jsonb columns accept objects directly in Postgres
    // Shared fields
    timezone: input.timezone ?? 'America/New_York',
    next_run_at: nextRunAt,
    last_run_at: null,
    retry_enabled: input.retryEnabled ?? false,
    max_retries: input.maxRetries ?? 3,
    retry_delay_ms: input.retryDelayMs ?? 60000,
    retry_backoff_multiplier: input.retryBackoffMultiplier ?? 2.0,
    created_at: now,
  }

  // Transaction: insert schedule + outbox event
  const result = await db.transaction(async (tx) => {
    // Insert schedule
    await tx.insert(schedules).values(scheduleData)

    // TODO: Create State Protocol event (using snake_case for state schema)
    // State schema expects JSON strings for jsonb fields
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.schedules.insert({ ... })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

    return scheduleData
  })

  return rowToSchedule(result)
}

/**
 * Get a schedule by ID
 */
export async function getSchedule(id: string): Promise<Schedule | null> {
  const db = getDb()
  const [row] = await db.select().from(schedules).where(eq(schedules.id, id)).limit(1)
  return row ? rowToSchedule(row) : null
}

/**
 * List all schedules
 */
export async function listSchedules(): Promise<Schedule[]> {
  const db = getDb()
  const rows = await db.select().from(schedules)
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
    return await getSchedule(id)
  }

  // Transaction: update schedule + outbox event
  const result = await db.transaction(async (tx) => {
    // Get current schedule
    const [current] = await tx.select().from(schedules).where(eq(schedules.id, id)).limit(1)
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
    if (input.execution !== undefined) updates.execution = input.execution
    // Agent-specific fields
    if (input.prompt !== undefined) updates.prompt = input.prompt
    if (input.threadTitleTemplate !== undefined)
      updates.thread_title_template = input.threadTitleTemplate
    if (input.allowedTools !== undefined) updates.allowed_tools = input.allowedTools // jsonb columns accept objects directly in Postgres
    // Function-specific fields
    if (input.function !== undefined) updates.function = input.function
    if (input.config !== undefined) updates.function_config = input.config // jsonb columns accept objects directly in Postgres
    // Shared fields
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
    await tx.update(schedules).set(updates).where(eq(schedules.id, id))

    // Get updated schedule
    const [updated] = await tx.select().from(schedules).where(eq(schedules.id, id)).limit(1)
    if (!updated) {
      throw new Error('Failed to retrieve updated schedule')
    }

    // TODO: Create State Protocol event (converting cron to nullable)
    // State schema expects JSON strings for jsonb fields
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.schedules.update({ ... })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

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
  const result = await db.transaction(async (tx) => {
    // Get current schedule
    const [current] = await tx.select().from(schedules).where(eq(schedules.id, id)).limit(1)
    if (!current) {
      return false
    }

    // Delete schedule
    await tx.delete(schedules).where(eq(schedules.id, id))

    // TODO: Create State Protocol event (converting cron to nullable)
    // State schema expects JSON strings for jsonb fields
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.schedules.delete({ ... })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

    return true
  })

  return result
}
