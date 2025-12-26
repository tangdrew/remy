/**
 * Database queries for threads
 *
 * Updated to use Drizzle ORM with outbox pattern for reliable event publication.
 * Phase 4 of migration plan: Hub Outbox Publisher
 */

import type { CreateThreadInput, Thread, ThreadStatus, UpdateThreadInput } from '@remy/core'
import { generateThreadId } from '@remy/core'
import { stateSchema } from '@remy/core/state/schema'
import { and, eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { outbox, threads } from '../drizzle-schema'

/**
 * Database row type for threads (snake_case)
 * Drizzle stores dates as ISO strings in SQLite text columns
 */
interface ThreadRow {
  readonly id: string
  readonly title: string | null
  readonly status: string
  readonly source_type: string
  readonly source_id: string | null
  readonly created_at: string
  readonly updated_at: string
}

/**
 * Convert database row to Thread type
 */
function rowToThread(row: ThreadRow): Thread {
  return {
    id: row.id,
    title: row.title,
    status: row.status as ThreadStatus,
    sourceType: row.source_type as Thread['sourceType'],
    sourceId: row.source_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }
}

/**
 * NOTE: These functions currently maintain the old LiveStore API for backward compatibility.
 * They need to be updated to accept a HubDatabase instance as the first parameter.
 * For now, they use a temporary global db instance (set by setThreadsDatabase).
 *
 * TODO: Update all callers to pass db instance explicitly.
 */

let _globalDb: HubDatabase | null = null

/**
 * Temporary function to set the database instance.
 * This allows gradual migration from LiveStore to Drizzle.
 */
export function setThreadsDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Database not initialized. Call setThreadsDatabase() first.')
  }
  return _globalDb
}

/**
 * Create a new thread
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function createThread(input: CreateThreadInput): Promise<Thread> {
  const db = getDb()
  const id = input.id || generateThreadId()
  const now = new Date().toISOString()

  const threadData = {
    id,
    title: input.title ?? null,
    status: 'active' as const,
    source_type: input.sourceType,
    source_id: input.sourceId ?? null,
    created_at: now,
    updated_at: now,
  }

  // Transaction: insert thread + outbox event
  const result = db.transaction((tx) => {
    // Insert thread
    tx.insert(threads).values(threadData).run()

    // Create State Protocol event using the schema helpers
    const event = stateSchema.threads.insert({
      value: threadData,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return threadData
  })

  return rowToThread(result)
}

/**
 * Get a thread by ID
 */
export function getThread(id: string): Thread | null {
  const db = getDb()
  const row = db.select().from(threads).where(eq(threads.id, id)).get()
  return row ? rowToThread(row) : null
}

/**
 * List all threads with optional status filter
 */
export function listThreads(status?: ThreadStatus): Thread[] {
  const db = getDb()

  const rows = status
    ? db.select().from(threads).where(eq(threads.status, status)).all()
    : db.select().from(threads).all()

  return rows.map(rowToThread)
}

/**
 * Update a thread
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function updateThread(id: string, input: UpdateThreadInput): Promise<Thread | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing thread
    return getThread(id)
  }

  const now = new Date().toISOString()

  // Transaction: update thread + outbox event
  const result = db.transaction((tx) => {
    // Get current thread
    const current = tx.select().from(threads).where(eq(threads.id, id)).get()
    if (!current) {
      return null
    }

    // Build update object
    const updates: Partial<ThreadRow> = {
      updated_at: now,
    }
    if (input.title !== undefined) updates.title = input.title
    if (input.status !== undefined) updates.status = input.status

    // Update thread
    tx.update(threads).set(updates).where(eq(threads.id, id)).run()

    // Get updated thread
    const updated = tx.select().from(threads).where(eq(threads.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated thread')
    }

    // Create State Protocol event
    const event = stateSchema.threads.update({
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

  return result ? rowToThread(result) : null
}

/**
 * Delete a thread (also deletes messages and tool calls via CASCADE)
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function deleteThread(id: string): Promise<boolean> {
  const db = getDb()

  // Transaction: delete thread + outbox event
  const result = db.transaction((tx) => {
    // Get current thread
    const current = tx.select().from(threads).where(eq(threads.id, id)).get()
    if (!current) {
      return false
    }

    // Delete thread (CASCADE will delete related records)
    tx.delete(threads).where(eq(threads.id, id)).run()

    // Create State Protocol event
    const event = stateSchema.threads.delete({
      value: current,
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

/**
 * Get threads by source
 */
export function getThreadsBySource(sourceType: Thread['sourceType'], sourceId: string): Thread[] {
  const db = getDb()

  const rows = db
    .select()
    .from(threads)
    .where(and(eq(threads.source_type, sourceType), eq(threads.source_id, sourceId)))
    .all()

  return rows.map(rowToThread)
}

/**
 * Update thread status only
 * Convenience function for status transitions (active -> completed/cancelled/error)
 */
export async function updateThreadStatus(id: string, status: ThreadStatus): Promise<Thread | null> {
  return updateThread(id, { status })
}
