/**
 * Database queries for schedule runs
 */

import type { CreateScheduleRunInput, ScheduleRun, UpdateScheduleRunInput } from '@remy/core'
import { generateId, ID_PREFIXES } from '@remy/core/utils'
import { and, desc, eq, gte, sql } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { scheduleRuns } from '../drizzle-schema'

/**
 * Database row type for schedule runs (snake_case)
 */
interface ScheduleRunRow {
  id: string
  schedule_id: string
  execution: string
  thread_id: string | null
  result: unknown // jsonb column returns unknown in Postgres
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
    result: row.result as string | null, // jsonb is already parsed by Postgres driver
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

  await db.insert(scheduleRuns).values(runData)

  return rowToScheduleRun(runData)
}

/**
 * Get a schedule run by ID
 */
export async function getScheduleRun(id: string): Promise<ScheduleRun | null> {
  const db = getDb()
  const [row] = await db.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).limit(1)
  return row ? rowToScheduleRun(row) : null
}

/**
 * Update a schedule run
 */
export async function updateScheduleRun(
  id: string,
  input: UpdateScheduleRunInput
): Promise<ScheduleRun | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing run
    return await getScheduleRun(id)
  }

  const [current] = await db.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).limit(1)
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
  await db.update(scheduleRuns).set(updates).where(eq(scheduleRuns.id, id))

  // Get updated run
  const [updated] = await db.select().from(scheduleRuns).where(eq(scheduleRuns.id, id)).limit(1)
  if (!updated) {
    throw new Error('Failed to retrieve updated schedule run')
  }

  return rowToScheduleRun(updated)
}

/**
 * List schedule runs for a specific schedule
 */
export async function listScheduleRunsForSchedule(
  scheduleId: string,
  limit = 50
): Promise<ScheduleRun[]> {
  const db = getDb()
  const rows = await db
    .select()
    .from(scheduleRuns)
    .where(eq(scheduleRuns.schedule_id, scheduleId))
    .orderBy(desc(scheduleRuns.started_at))
    .limit(limit)

  return rows.map(rowToScheduleRun)
}

/**
 * Get the latest run for a schedule
 */
export async function getLatestRunForSchedule(scheduleId: string): Promise<ScheduleRun | null> {
  const db = getDb()
  const [row] = await db
    .select()
    .from(scheduleRuns)
    .where(eq(scheduleRuns.schedule_id, scheduleId))
    .orderBy(desc(scheduleRuns.started_at))
    .limit(1)

  return row ? rowToScheduleRun(row) : null
}

/**
 * Get run statistics for a schedule
 *
 * Returns success rate and average duration for the last N days
 */
export async function getRunStatistics(
  scheduleId: string,
  lastNDays = 30
): Promise<{
  totalRuns: number
  successfulRuns: number
  failedRuns: number
  successRate: number
  avgDurationMs: number | null
}> {
  const db = getDb()
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - lastNDays)
  const cutoffDateStr = cutoffDate.toISOString()

  const runs = await db
    .select()
    .from(scheduleRuns)
    .where(
      and(eq(scheduleRuns.schedule_id, scheduleId), gte(scheduleRuns.started_at, cutoffDateStr))
    )

  const totalRuns = runs.length
  const successfulRuns = runs.filter((r: ScheduleRunRow) => r.status === 'completed').length
  const failedRuns = runs.filter(
    (r: ScheduleRunRow) => r.status === 'failed' || r.status === 'timed_out'
  ).length
  const successRate = totalRuns > 0 ? (successfulRuns / totalRuns) * 100 : 0

  // Calculate average duration only for completed runs
  const completedRuns = runs.filter(
    (r: ScheduleRunRow) => r.status === 'completed' && r.duration_ms !== null
  )
  const avgDurationMs =
    completedRuns.length > 0
      ? completedRuns.reduce((sum: number, r: ScheduleRunRow) => sum + (r.duration_ms || 0), 0) /
        completedRuns.length
      : null

  return {
    totalRuns,
    successfulRuns,
    failedRuns,
    successRate,
    avgDurationMs,
  }
}
