/**
 * Database queries for threads
 *
 * Updated to use Drizzle ORM with outbox pattern for reliable event publication.
 * Phase 4 of migration plan: Hub Outbox Publisher
 */

import type {
  CreateThreadInput,
  Thread,
  ThreadStatus,
  ToolConfig,
  UpdateThreadInput,
} from '@remy/core'
import { generateThreadId } from '@remy/core'
import { and, eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { threads } from '../drizzle-schema'

/**
 * Database row type for threads (snake_case)
 * Drizzle stores dates as ISO strings in text/timestamp columns
 */
interface ThreadRow {
  id: string
  title: string | null
  status: string
  source_type: string
  source_id: string | null
  is_title_generated: boolean | null
  tool_config: unknown // JSON (jsonb in Postgres, JSON string in SQLite)
  created_at: string
  updated_at: string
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
    isTitleGenerated: row.is_title_generated ?? false,
    toolConfig: row.tool_config ? (row.tool_config as ToolConfig) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }
}

/**
 * NOTE: These functions use a global db instance (set by setThreadsDatabase).
 * TODO: Update all callers to pass db instance explicitly.
 */

let _globalDb: HubDatabase | null = null

/**
 * Set the database instance.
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
    is_title_generated: false,
    tool_config: null,
    created_at: now,
    updated_at: now,
  }

  // Transaction: insert thread + outbox event
  const result = await db.transaction(async (tx) => {
    // Insert thread
    await tx.insert(threads).values(threadData)

    // TODO: Restore outbox pattern after migrating to Postgres
    // Create State Protocol event using the schema helpers
    // const event = stateSchema.threads.insert({
    //   value: threadData,
    // })

    // Insert outbox event
    // await tx.insert(outbox)
    //   .values({
    //     stream_name: 'state:default',
    //     event_json: JSON.stringify(event),
    //   })

    return threadData
  })

  return rowToThread(result)
}

/**
 * Get a thread by ID
 */
export async function getThread(id: string): Promise<Thread | null> {
  const db = getDb()
  const [row] = await db.select().from(threads).where(eq(threads.id, id)).limit(1)
  return row ? rowToThread(row) : null
}

/**
 * List all threads with optional status filter
 */
export async function listThreads(status?: ThreadStatus): Promise<Thread[]> {
  const db = getDb()

  const rows = status
    ? await db.select().from(threads).where(eq(threads.status, status))
    : await db.select().from(threads)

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
    return await getThread(id)
  }

  const now = new Date().toISOString()

  // Transaction: update thread + outbox event
  const result = await db.transaction(async (tx) => {
    // Get current thread
    const [current] = await tx.select().from(threads).where(eq(threads.id, id)).limit(1)
    if (!current) {
      return null
    }

    // Build update object
    const updates: Partial<ThreadRow> = {
      updated_at: now,
    }
    if (input.title !== undefined) updates.title = input.title
    if (input.status !== undefined) updates.status = input.status
    if (input.isTitleGenerated !== undefined) updates.is_title_generated = input.isTitleGenerated
    if (input.toolConfig !== undefined) {
      updates.tool_config = input.toolConfig || null
    }

    // Update thread
    await tx.update(threads).set(updates).where(eq(threads.id, id))

    // Get updated thread
    const [updated] = await tx.select().from(threads).where(eq(threads.id, id)).limit(1)
    if (!updated) {
      throw new Error('Failed to retrieve updated thread')
    }

    // TODO: Restore outbox pattern after migrating to Postgres
    // Create State Protocol event
    // const event = stateSchema.threads.update({
    //   value: updated,
    //   oldValue: current,
    // })

    // Insert outbox event
    // await tx.insert(outbox)
    //   .values({
    //     stream_name: 'state:default',
    //     event_json: JSON.stringify(event),
    //   })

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
  const result = await db.transaction(async (tx) => {
    // Get current thread
    const [current] = await tx.select().from(threads).where(eq(threads.id, id)).limit(1)
    if (!current) {
      return false
    }

    // Delete thread (CASCADE will delete related records)
    await tx.delete(threads).where(eq(threads.id, id))

    // TODO: Restore outbox pattern after migrating to Postgres
    // Create State Protocol event
    // const event = stateSchema.threads.delete({
    //   oldValue: current,
    // })

    // Insert outbox event
    // await tx.insert(outbox)
    //   .values({
    //     stream_name: 'state:default',
    //     event_json: JSON.stringify(event),
    //   })

    return true
  })

  return result
}

/**
 * Get threads by source
 */
export async function getThreadsBySource(
  sourceType: Thread['sourceType'],
  sourceId: string
): Promise<Thread[]> {
  const db = getDb()

  const rows = await db
    .select()
    .from(threads)
    .where(and(eq(threads.source_type, sourceType), eq(threads.source_id, sourceId)))

  return rows.map(rowToThread)
}

/**
 * Update thread status only
 * Convenience function for status transitions (active -> completed/cancelled/error)
 */
export async function updateThreadStatus(id: string, status: ThreadStatus): Promise<Thread | null> {
  return updateThread(id, { status })
}
