/**
 * Database queries for schedule runs
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 */

import type { CreateScheduleRunInput, ScheduleRun, UpdateScheduleRunInput } from '@remy/core'
import { stateSchema, type ScheduleRunState } from '@remy/core/state/schema'
import { generateId, ID_PREFIXES } from '@remy/core/utils'
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { outbox, scheduleRuns } from '../drizzle-schema'

/**
 * Database row type for schedule runs (snake_case)
 */
interface ScheduleRunRow {
  id: string
  schedule_id: string
  execution: string
  thread_id: string | null
  result: string | null
  started_at: string
  completed_at: string | null
  duration_ms: number | null
  status: string
  error_type: string | null
  error_message: string | null
  error_stack: string | null
  attempt_number: number
  retry_of_run_id: string | null
  triggered_by: string
  scheduled_time: string
}

/**
 * Convert database row to ScheduleRun type
 */
function rowToScheduleRun(row: ScheduleRunRow): ScheduleRun {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    execution: row.execution as 'agent' | 'function',
    threadId: row.thread_id,
    result: row.result,
    startedAt: new Date(row.started_at),
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    durationMs: row.duration_ms,
    status: row.status as ScheduleRun['status'],
    errorType: row.error_type,
    errorMessage: row.error_message,
    errorStack: row.error_stack,
    attemptNumber: row.attempt_number,
    retryOfRunId: row.retry_of_run_id,
    triggeredBy: row.triggered_by as ScheduleRun['triggeredBy'],
    scheduledTime: new Date(row.scheduled_time),
  }
}

/**
 * Global database instance
 */
let _globalDb: HubDatabase | null = null

/**
 * Set the database instance
 */
export function setScheduleRunsDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Database not initialized. Call setScheduleRunsDatabase() first.')
  }
  return _globalDb
}

/**
 * Generate a schedule run ID
 */
function generateScheduleRunId(): string {
  return generateId(ID_PREFIXES.schedule)
}

/**
 * Create a new schedule run
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function createScheduleRun(input: CreateScheduleRunInput): Promise<ScheduleRun> {
  const db = getDb()
  const id = input.id || generateScheduleRunId()
  const now = new Date().toISOString()

  const runData: ScheduleRunRow = {
    id,
    schedule_id: input.scheduleId,
    execution: input.execution,
    thread_id: input.threadId ?? null,
    result: null,
    started_at: now,
    completed_at: null,
    duration_ms: null,
    status: 'running',
    error_type: null,
    error_message: null,
    error_stack: null,
    attempt_number: input.attemptNumber ?? 1,
    retry_of_run_id: input.retryOfRunId ?? null,
    triggered_by: input.triggeredBy ?? 'cron',
    scheduled_time: input.scheduledTime.toISOString(),
  }

  // Transaction: insert run + outbox event
  const result = db.transaction((tx) => {
    // Insert schedule run
    tx.insert(scheduleRuns).values(runData).run()

    // Create State Protocol event
    const stateData: ScheduleRunState = {
      id: runData.id,
      schedule_id: runData.schedule_id,
      execution: runData.execution as 'agent' | 'function',
      thread_id: runData.thread_id,
      result: runData.result,
      started_at: runData.started_at,
      completed_at: runData.completed_at,
      duration_ms: runData.duration_ms,
      status: runData.status as ScheduleRunState['status'],
      error_type: runData.error_type,
      error_message: runData.error_message,
      error_stack: runData.error_stack,
      attempt_number: runData.attempt_number,
      retry_of_run_id: runData.retry_of_run_id,
      triggered_by: runData.triggered_by as ScheduleRunState['triggered_by'],
      scheduled_time: runData.scheduled_time,
    }

    const event = stateSchema.scheduleRuns.insert({
      value: stateData,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return runData
  })

  return rowToScheduleRun(result)
}

/**
 * Get a schedule run by ID
 */
export function getScheduleRun(id: string): ScheduleRun | null {
  const db = getDb()
  const row = db.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).get()
  return row ? rowToScheduleRun(row) : null
}

/**
 * Update a schedule run
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function updateScheduleRun(
  id: string,
  input: UpdateScheduleRunInput
): Promise<ScheduleRun | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing run
    return getScheduleRun(id)
  }

  // Transaction: update run + outbox event
  const result = db.transaction((tx) => {
    // Get current run
    const current = tx.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).get()
    if (!current) {
      return null
    }

    // Build update object
    const updates: Partial<ScheduleRunRow> = {}
    if (input.threadId !== undefined) updates.thread_id = input.threadId
    if (input.result !== undefined) updates.result = input.result
    if (input.completedAt !== undefined)
      updates.completed_at = input.completedAt ? input.completedAt.toISOString() : null
    if (input.durationMs !== undefined) updates.duration_ms = input.durationMs
    if (input.status !== undefined) updates.status = input.status
    if (input.errorType !== undefined) updates.error_type = input.errorType
    if (input.errorMessage !== undefined) updates.error_message = input.errorMessage
    if (input.errorStack !== undefined) updates.error_stack = input.errorStack

    // Update run
    tx.update(scheduleRuns).set(updates).where(eq(scheduleRuns.id, id)).run()

    // Get updated run
    const updated = tx.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated schedule run')
    }

    // Create State Protocol event
    const stateValue: ScheduleRunState = {
      id: updated.id,
      schedule_id: updated.schedule_id,
      execution: updated.execution as 'agent' | 'function',
      thread_id: updated.thread_id,
      result: updated.result,
      started_at: updated.started_at,
      completed_at: updated.completed_at,
      duration_ms: updated.duration_ms,
      status: updated.status as ScheduleRunState['status'],
      error_type: updated.error_type,
      error_message: updated.error_message,
      error_stack: updated.error_stack,
      attempt_number: updated.attempt_number,
      retry_of_run_id: updated.retry_of_run_id,
      triggered_by: updated.triggered_by as ScheduleRunState['triggered_by'],
      scheduled_time: updated.scheduled_time,
    }
    const stateOldValue: ScheduleRunState = {
      id: current.id,
      schedule_id: current.schedule_id,
      execution: current.execution as 'agent' | 'function',
      thread_id: current.thread_id,
      result: current.result,
      started_at: current.started_at,
      completed_at: current.completed_at,
      duration_ms: current.duration_ms,
      status: current.status as ScheduleRunState['status'],
      error_type: current.error_type,
      error_message: current.error_message,
      error_stack: current.error_stack,
      attempt_number: current.attempt_number,
      retry_of_run_id: current.retry_of_run_id,
      triggered_by: current.triggered_by as ScheduleRunState['triggered_by'],
      scheduled_time: current.scheduled_time,
    }
    const event = stateSchema.scheduleRuns.update({
      value: stateValue,
      oldValue: stateOldValue,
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

  return result ? rowToScheduleRun(result) : null
}

/**
 * List schedule runs for a specific schedule
 */
export function listScheduleRunsForSchedule(scheduleId: string, limit = 50): ScheduleRun[] {
  const db = getDb()
  const rows = db
    .select()
    .from(scheduleRuns)
    .where(eq(scheduleRuns.schedule_id, scheduleId))
    .orderBy(desc(scheduleRuns.started_at))
    .limit(limit)
    .all()

  return rows.map(rowToScheduleRun)
}

/**
 * Get the latest run for a schedule
 */
export function getLatestRunForSchedule(scheduleId: string): ScheduleRun | null {
  const db = getDb()
  const row = db
    .select()
    .from(scheduleRuns)
    .where(eq(scheduleRuns.schedule_id, scheduleId))
    .orderBy(desc(scheduleRuns.started_at))
    .limit(1)
    .get()

  return row ? rowToScheduleRun(row) : null
}

/**
 * Get run statistics for a schedule
 *
 * Returns success rate and average duration for the last N days
 */
export function getRunStatistics(
  scheduleId: string,
  lastNDays = 30
): {
  totalRuns: number
  successfulRuns: number
  failedRuns: number
  successRate: number
  avgDurationMs: number | null
} {
  const db = getDb()
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - lastNDays)
  const cutoffDateStr = cutoffDate.toISOString()

  const runs = db
    .select()
    .from(scheduleRuns)
    .where(
      and(eq(scheduleRuns.schedule_id, scheduleId), gte(scheduleRuns.started_at, cutoffDateStr))
    )
    .all()

  const totalRuns = runs.length
  const successfulRuns = runs.filter((r) => r.status === 'completed').length
  const failedRuns = runs.filter((r) => r.status === 'failed' || r.status === 'timed_out').length
  const successRate = totalRuns > 0 ? (successfulRuns / totalRuns) * 100 : 0

  // Calculate average duration only for completed runs
  const completedRuns = runs.filter((r) => r.status === 'completed' && r.duration_ms !== null)
  const avgDurationMs =
    completedRuns.length > 0
      ? completedRuns.reduce((sum, r) => sum + (r.duration_ms || 0), 0) / completedRuns.length
      : null

  return {
    totalRuns,
    successfulRuns,
    failedRuns,
    successRate,
    avgDurationMs,
  }
}
