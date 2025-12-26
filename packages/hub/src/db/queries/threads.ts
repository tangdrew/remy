/**
 * Database queries for threads
 */

import type { CreateThreadInput, Thread, ThreadStatus, UpdateThreadInput } from '@remy/core'
import { generateThreadId } from '@remy/core'
import { commitWithSync, events, firstOrNull, getCurrentStore, tables } from '../client'

/**
 * Database row type for threads (snake_case from LiveStore)
 * LiveStore stores dates as ISO strings in SQLite text columns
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
 * Create a new thread
 */
export async function createThread(input: CreateThreadInput): Promise<Thread> {
  const store = getCurrentStore()
  const id = input.id || generateThreadId()
  const now = new Date().toISOString()

  // Commit the thread creation event (with sync log)
  await commitWithSync(
    store,
    events.threadCreated({
      id,
      title: input.title,
      status: 'active',
      source_type: input.sourceType,
      source_id: input.sourceId,
      created_at: now,
      updated_at: now,
    })
  )

  // Query and return the created thread
  const rows = store.query(tables.threads.where({ id }).limit(1))
  const row = firstOrNull(rows)

  if (!row) {
    throw new Error('Failed to create thread')
  }

  return rowToThread(row)
}

/**
 * Get a thread by ID
 */
export function getThread(id: string): Thread | null {
  const store = getCurrentStore()
  const rows = store.query(tables.threads.where({ id }).limit(1))
  const row = firstOrNull(rows)
  return row ? rowToThread(row) : null
}

/**
 * List all threads with optional status filter
 */
export function listThreads(status?: ThreadStatus): Thread[] {
  const store = getCurrentStore()

  const query = status
    ? tables.threads.where({ status }).orderBy('created_at', 'desc')
    : tables.threads.orderBy('created_at', 'desc')

  const rows = store.query(query)
  return rows.map(rowToThread)
}

/**
 * Update a thread
 */
export async function updateThread(id: string, input: UpdateThreadInput): Promise<Thread | null> {
  const store = getCurrentStore()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing thread
    return getThread(id)
  }

  const now = new Date().toISOString()

  // Commit the thread update event (with sync log)
  await commitWithSync(
    store,
    events.threadUpdated({
      id,
      ...input,
      updated_at: now,
    })
  )

  // Query and return the updated thread
  const rows = store.query(tables.threads.where({ id }).limit(1))
  const row = firstOrNull(rows)
  return row ? rowToThread(row) : null
}

/**
 * Delete a thread (also deletes messages and tool calls via CASCADE)
 */
export async function deleteThread(id: string): Promise<boolean> {
  const store = getCurrentStore()

  // Check if thread exists
  const existsRows = store.query(tables.threads.where({ id }).limit(1))
  const exists = firstOrNull(existsRows)

  if (!exists) {
    return false
  }

  // Commit the thread deletion event (with sync log)
  await commitWithSync(store, events.threadDeleted({ id }))

  return true
}

/**
 * Get threads by source
 */
export function getThreadsBySource(sourceType: Thread['sourceType'], sourceId: string): Thread[] {
  const store = getCurrentStore()

  const rows = store.query(
    tables.threads
      .where({ source_type: sourceType, source_id: sourceId })
      .orderBy('created_at', 'desc')
  )

  return rows.map(rowToThread)
}

/**
 * Update thread status only
 * Convenience function for status transitions (active -> completed/cancelled/error)
 */
export async function updateThreadStatus(id: string, status: ThreadStatus): Promise<Thread | null> {
  const store = getCurrentStore()
  const now = new Date().toISOString()

  // Commit the thread status update event (with sync log)
  await commitWithSync(
    store,
    events.threadUpdated({
      id,
      status,
      updated_at: now,
    })
  )

  // Query and return the updated thread
  const rows = store.query(tables.threads.where({ id }).limit(1))
  const row = firstOrNull(rows)
  return row ? rowToThread(row) : null
}
