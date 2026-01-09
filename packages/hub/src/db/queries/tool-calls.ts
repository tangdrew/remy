/**
 * Database queries for tool calls
 *
 * Uses Drizzle ORM for database operations.
 * Data changes are automatically replicated via Postgres logical replication (Zero Sync).
 */

import type { CreateToolCallInput, ToolCall, ToolCallStatus, UpdateToolCallInput } from '@remy/core'
import { generateToolCallId } from '@remy/core'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb, initDb } from '../instance'
import type { HubDatabase } from '../drizzle-client'
import { toolCalls } from '../drizzle-schema'

/**
 * Database row type (snake_case)
 */
interface ToolCallRow {
  id: string
  thread_id: string
  tool: string
  arguments: unknown // JSON (jsonb in Postgres, JSON string in SQLite)
  worker_id: string | null
  status: string
  result: unknown // JSON (jsonb in Postgres, JSON string in SQLite)
  error: unknown // JSON (jsonb in Postgres, JSON string in SQLite)
  started_at: string | null
  completed_at: string | null
  created_at: string
}

/**
 * Helper to convert database row to ToolCall type
 */
function rowToToolCall(row: ToolCallRow): ToolCall {
  return {
    id: row.id,
    threadId: row.thread_id,
    tool: row.tool,
    arguments: (row.arguments as Record<string, unknown>) || {},
    workerId: row.worker_id || null,
    status: row.status as ToolCallStatus,
    result: row.result || null,
    error: row.error || null,
    startedAt: row.started_at ? new Date(row.started_at) : null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * @deprecated Use initDb() from '@remy/hub/db' instead.
 * This entire module is deprecated - use message-parts.ts instead.
 */
export function setToolCallsDatabase(db: HubDatabase): void {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  initDb(db)
}

/**
 * Create a new tool call
 * @deprecated Use message-parts.ts instead
 */
export async function createToolCall(input: CreateToolCallInput): Promise<ToolCall> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()
  const id = input.id || generateToolCallId()
  const now = new Date().toISOString()

  const toolCallData = {
    id,
    thread_id: input.threadId,
    tool: input.tool,
    arguments: input.arguments,
    worker_id: input.workerId || null,
    status: 'pending' as const,
    result: null,
    error: null,
    started_at: null,
    completed_at: null,
    created_at: now,
  }

  const result = await db.transaction(async (tx) => {
    await tx.insert(toolCalls).values(toolCallData)
    return toolCallData
  })

  return rowToToolCall(result)
}

/**
 * Get a tool call by ID
 * @deprecated Use message-parts.ts instead
 */
export async function getToolCall(id: string): Promise<ToolCall | null> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()
  const [row] = await db.select().from(toolCalls).where(eq(toolCalls.id, id)).limit(1)
  return row ? rowToToolCall(row) : null
}

/**
 * List tool calls for a thread
 * @deprecated Use message-parts.ts instead
 */
export async function listToolCalls(threadId: string): Promise<ToolCall[]> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()
  const rows = await db
    .select()
    .from(toolCalls)
    .where(eq(toolCalls.thread_id, threadId))
    .orderBy(asc(toolCalls.created_at))

  return rows.map(rowToToolCall)
}

/**
 * List tool calls by status
 * @deprecated Use message-parts.ts instead
 */
export async function listToolCallsByStatus(status: ToolCallStatus): Promise<ToolCall[]> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()
  const rows = await db
    .select()
    .from(toolCalls)
    .where(eq(toolCalls.status, status))
    .orderBy(asc(toolCalls.created_at))

  return rows.map(rowToToolCall)
}

/**
 * List tool calls by worker
 * @deprecated Use message-parts.ts instead
 */
export async function listToolCallsByWorker(workerId: string): Promise<ToolCall[]> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()
  const rows = await db
    .select()
    .from(toolCalls)
    .where(eq(toolCalls.worker_id, workerId))
    .orderBy(desc(toolCalls.created_at))

  return rows.map(rowToToolCall)
}

/**
 * Update a tool call
 * @deprecated Use message-parts.ts instead
 */
export async function updateToolCall(
  id: string,
  input: UpdateToolCallInput
): Promise<ToolCall | null> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()

  if (Object.keys(input).length === 0) {
    return await getToolCall(id)
  }

  const result = await db.transaction(async (tx) => {
    const updates: Partial<ToolCallRow> = {}

    if (input.workerId !== undefined) {
      updates.worker_id = input.workerId
    }
    if (input.status !== undefined) {
      updates.status = input.status
    }
    if (input.result !== undefined) {
      updates.result = input.result
    }
    if (input.error !== undefined) {
      updates.error = input.error
    }
    if (input.startedAt !== undefined) {
      updates.started_at = input.startedAt.toISOString()
    }
    if (input.completedAt !== undefined) {
      updates.completed_at = input.completedAt.toISOString()
    }

    await tx.update(toolCalls).set(updates).where(eq(toolCalls.id, id))

    const [updated] = await tx.select().from(toolCalls).where(eq(toolCalls.id, id)).limit(1)
    if (!updated) {
      throw new Error('Failed to retrieve updated tool call')
    }

    return updated
  })

  return result ? rowToToolCall(result) : null
}

/**
 * Delete a tool call
 * @deprecated Use message-parts.ts instead
 */
export async function deleteToolCall(id: string): Promise<boolean> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()

  const result = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(toolCalls).where(eq(toolCalls.id, id)).limit(1)
    if (!current) {
      return false
    }

    await tx.delete(toolCalls).where(eq(toolCalls.id, id))
    return true
  })

  return result
}

/**
 * Get pending tool calls (oldest first)
 * @deprecated Use message-parts.ts instead
 */
export async function getPendingToolCalls(limitCount?: number): Promise<ToolCall[]> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()

  const baseQuery = db
    .select()
    .from(toolCalls)
    .where(eq(toolCalls.status, 'pending'))
    .orderBy(asc(toolCalls.created_at))

  const rows = limitCount ? await baseQuery.limit(limitCount) : await baseQuery

  return rows.map(rowToToolCall)
}

/**
 * Claim a pending tool call for a worker
 * @deprecated Use message-parts.ts instead
 */
export async function claimToolCall(id: string, workerId: string): Promise<ToolCall | null> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const existing = await getToolCall(id)
  if (!existing || existing.status !== 'pending') {
    return null
  }

  return updateToolCall(id, {
    workerId,
    status: 'running',
    startedAt: new Date(),
  })
}

/**
 * Complete a tool call with success
 * @deprecated Use message-parts.ts instead
 */
export async function completeToolCall(id: string, result: unknown): Promise<ToolCall | null> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  return updateToolCall(id, {
    status: 'completed',
    result,
    completedAt: new Date(),
  })
}

/**
 * Fail a tool call with error
 * @deprecated Use message-parts.ts instead
 */
export async function failToolCall(id: string, error: unknown): Promise<ToolCall | null> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  return updateToolCall(id, {
    status: 'failed',
    error,
    completedAt: new Date(),
  })
}

/**
 * Cancel all pending tool calls for a thread
 * @deprecated Use message-parts.ts instead
 */
export async function cancelThreadToolCalls(threadId: string): Promise<number> {
  console.warn('DEPRECATED: Use message-parts.ts instead')
  const db = getDb()

  const pendingCalls = await db
    .select()
    .from(toolCalls)
    .where(and(eq(toolCalls.thread_id, threadId), eq(toolCalls.status, 'pending')))

  const now = new Date()
  const errorMessage = { message: 'Thread cancelled' }

  for (const call of pendingCalls) {
    await updateToolCall(call.id, {
      status: 'failed',
      error: errorMessage,
      completedAt: now,
    })
  }

  return pendingCalls.length
}
