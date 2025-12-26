/**
 * Database queries for tool calls
 */

import type { CreateToolCallInput, ToolCall, ToolCallStatus, UpdateToolCallInput } from '@remy/core'
import { generateToolCallId } from '@remy/core'
import { commitWithSync, events, getStore, tables } from '../client'

/**
 * Database row type from LiveStore (snake_case)
 * LiveStore stores dates as ISO strings in SQLite text columns
 */
interface ToolCallRow {
  readonly id: string
  readonly thread_id: string
  readonly tool: string
  readonly arguments: string
  readonly worker_id: string | null
  readonly status: string
  readonly result: string | null
  readonly error: string | null
  readonly started_at: string | null
  readonly completed_at: string | null
  readonly created_at: string
}

/**
 * Helper to convert database row to ToolCall type
 */
function rowToToolCall(row: ToolCallRow): ToolCall {
  return {
    id: row.id,
    threadId: row.thread_id,
    tool: row.tool,
    arguments: row.arguments ? JSON.parse(row.arguments) : {},
    workerId: row.worker_id || null,
    status: row.status as ToolCallStatus,
    result: row.result ? JSON.parse(row.result) : null,
    error: row.error ? JSON.parse(row.error) : null,
    startedAt: row.started_at ? new Date(row.started_at) : null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Create a new tool call
 */
export async function createToolCall(input: CreateToolCallInput): Promise<ToolCall> {
  const store = await getStore()
  const id = input.id || generateToolCallId()
  const now = new Date().toISOString()

  await commitWithSync(
    store,
    events.toolCallCreated({
      id,
      thread_id: input.threadId,
      tool: input.tool,
      arguments: JSON.stringify(input.arguments),
      worker_id: input.workerId || undefined,
      status: 'pending',
      created_at: now,
    })
  )

  const result = await store.query(tables.tool_calls.where({ id }).first())

  if (!result) {
    throw new Error('Failed to create tool call')
  }

  return rowToToolCall(result)
}

/**
 * Get a tool call by ID
 */
export async function getToolCall(id: string): Promise<ToolCall | null> {
  const store = await getStore()

  const result = await store.query(tables.tool_calls.where({ id }).first())

  return result ? rowToToolCall(result) : null
}

/**
 * List tool calls for a thread
 */
export async function listToolCalls(threadId: string): Promise<ToolCall[]> {
  const store = await getStore()

  const results = await store.query(
    tables.tool_calls.where({ thread_id: threadId }).orderBy('created_at', 'asc')
  )

  return results.map(rowToToolCall)
}

/**
 * List tool calls by status
 */
export async function listToolCallsByStatus(status: ToolCallStatus): Promise<ToolCall[]> {
  const store = await getStore()

  const results = await store.query(
    tables.tool_calls.where({ status }).orderBy('created_at', 'asc')
  )

  return results.map(rowToToolCall)
}

/**
 * List tool calls by worker
 */
export async function listToolCallsByWorker(workerId: string): Promise<ToolCall[]> {
  const store = await getStore()

  const results = await store.query(
    tables.tool_calls.where({ worker_id: workerId }).orderBy('created_at', 'desc')
  )

  return results.map(rowToToolCall)
}

/**
 * Update a tool call
 */
export async function updateToolCall(
  id: string,
  input: UpdateToolCallInput
): Promise<ToolCall | null> {
  const store = await getStore()

  // Build the update event payload
  interface UpdatePayload {
    id: string
    worker_id?: string
    status?: string
    result?: string
    error?: string
    started_at?: string
    completed_at?: string
  }

  const updates: UpdatePayload = { id }

  if (input.workerId !== undefined) {
    updates.worker_id = input.workerId
  }

  if (input.status !== undefined) {
    updates.status = input.status
  }

  if (input.result !== undefined) {
    updates.result = JSON.stringify(input.result)
  }

  if (input.error !== undefined) {
    updates.error = JSON.stringify(input.error)
  }

  if (input.startedAt !== undefined) {
    updates.started_at = input.startedAt.toISOString()
  }

  if (input.completedAt !== undefined) {
    updates.completed_at = input.completedAt.toISOString()
  }

  // If only id is provided, just return the existing tool call
  if (Object.keys(updates).length === 1) {
    return getToolCall(id)
  }

  await commitWithSync(store, events.toolCallUpdated(updates))

  return getToolCall(id)
}

/**
 * Delete a tool call
 */
export async function deleteToolCall(id: string): Promise<boolean> {
  const store = await getStore()

  // Check if it exists first
  const existing = await getToolCall(id)
  if (!existing) {
    return false
  }

  await commitWithSync(store, events.toolCallDeleted({ id }))

  return true
}

/**
 * Get pending tool calls (oldest first)
 */
export async function getPendingToolCalls(limitCount?: number): Promise<ToolCall[]> {
  const store = await getStore()

  const baseQuery = tables.tool_calls.where({ status: 'pending' }).orderBy('created_at', 'asc')
  const query = limitCount ? baseQuery.limit(limitCount) : baseQuery

  const results = await store.query(query)

  return results.map(rowToToolCall)
}

/**
 * Claim a pending tool call for a worker
 */
export async function claimToolCall(id: string, workerId: string): Promise<ToolCall | null> {
  const store = await getStore()

  // First check if the tool call exists and is pending
  const existing = await getToolCall(id)
  if (!existing || existing.status !== 'pending') {
    return null
  }

  await commitWithSync(
    store,
    events.toolCallUpdated({
      id,
      worker_id: workerId,
      status: 'running',
      started_at: new Date().toISOString(),
    })
  )

  return getToolCall(id)
}

/**
 * Complete a tool call with success
 */
export async function completeToolCall(id: string, result: unknown): Promise<ToolCall | null> {
  const store = await getStore()

  await commitWithSync(
    store,
    events.toolCallUpdated({
      id,
      status: 'completed',
      result: JSON.stringify(result),
      completed_at: new Date().toISOString(),
    })
  )

  return getToolCall(id)
}

/**
 * Fail a tool call with error
 */
export async function failToolCall(id: string, error: unknown): Promise<ToolCall | null> {
  const store = await getStore()

  await commitWithSync(
    store,
    events.toolCallUpdated({
      id,
      status: 'failed',
      error: JSON.stringify(error),
      completed_at: new Date().toISOString(),
    })
  )

  return getToolCall(id)
}

/**
 * Cancel all pending tool calls for a thread
 * Used when a thread is cancelled to clean up any pending work
 */
export async function cancelThreadToolCalls(threadId: string): Promise<number> {
  const store = await getStore()

  // Get all pending tool calls for this thread
  const pendingCalls = await store.query(
    tables.tool_calls.where({ thread_id: threadId, status: 'pending' })
  )

  // Update each one to failed status
  const now = new Date().toISOString()
  const errorMessage = JSON.stringify({ message: 'Thread cancelled' })

  for (const call of pendingCalls) {
    await commitWithSync(
      store,
      events.toolCallUpdated({
        id: call.id,
        status: 'failed',
        error: errorMessage,
        completed_at: now,
      })
    )
  }

  return pendingCalls.length
}
