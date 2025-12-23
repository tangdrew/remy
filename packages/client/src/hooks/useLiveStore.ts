/**
 * LiveStore Hook for Remy Client
 *
 * Provides access to the LiveStore instance and reactive queries
 * for threads, messages, approvals, and workers.
 */

import { queryDb } from '@livestore/livestore'
import { useQuery, useStore } from '@livestore/react'
import type { Approval, Message, Thread, ToolCall, Worker } from '@remy/core'
import { tables } from '@remy/hub/db'
import { useMemo } from 'react'

/**
 * Database row types (snake_case from SQLite)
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

interface MessageRow {
  readonly id: string
  readonly thread_id: string
  readonly role: string
  readonly content: string
  readonly created_at: string
}

interface ApprovalRow {
  readonly id: string
  readonly thread_id: string
  readonly call_id: string
  readonly tool: string
  readonly arguments: string // JSON string
  readonly summary: string | null
  readonly status: string
  readonly decided_by: string | null
  readonly decided_at: string | null
  readonly expires_at: string | null
  readonly created_at: string
}

interface WorkerRow {
  readonly id: string
  readonly name: string | null
  readonly secret_hash: string
  readonly platform: string | null // JSON string
  readonly capabilities: string | null // JSON string array
  readonly tools: string | null // JSON string
  readonly status: string
  readonly last_heartbeat: string | null
  readonly created_at: string
}

interface ToolCallRow {
  readonly id: string
  readonly thread_id: string
  readonly tool: string
  readonly arguments: string // JSON string
  readonly worker_id: string | null
  readonly status: string
  readonly result: string | null // JSON string
  readonly error: string | null // JSON string
  readonly started_at: string | null
  readonly completed_at: string | null
  readonly created_at: string
}

/**
 * Transform database rows to TypeScript types
 */
function rowToThread(row: ThreadRow): Thread {
  return {
    id: row.id,
    title: row.title,
    status: row.status as Thread['status'],
    sourceType: row.source_type as Thread['sourceType'],
    sourceId: row.source_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }
}

function rowToMessage(row: MessageRow): Message {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as Message['role'],
    content: row.content ?? '',
    createdAt: new Date(row.created_at),
  }
}

function rowToApproval(row: ApprovalRow): Approval {
  return {
    id: row.id,
    threadId: row.thread_id,
    callId: row.call_id,
    tool: row.tool,
    arguments: JSON.parse(row.arguments),
    summary: row.summary,
    status: row.status as Approval['status'],
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  }
}

function rowToWorker(row: WorkerRow): Worker {
  return {
    id: row.id,
    name: row.name,
    secretHash: row.secret_hash,
    platform: row.platform ? JSON.parse(row.platform) : null,
    capabilities: row.capabilities ? JSON.parse(row.capabilities) : [],
    tools: row.tools ? JSON.parse(row.tools) : null,
    status: row.status as Worker['status'],
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  }
}

function rowToToolCall(row: ToolCallRow): ToolCall {
  return {
    id: row.id,
    threadId: row.thread_id,
    tool: row.tool,
    arguments: row.arguments ? JSON.parse(row.arguments) : {},
    workerId: row.worker_id || null,
    status: row.status as ToolCall['status'],
    result: row.result ? JSON.parse(row.result) : null,
    error: row.error ? JSON.parse(row.error) : null,
    startedAt: row.started_at ? new Date(row.started_at) : null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Hook to access the LiveStore instance and sync connection state
 * Must be used within a LiveStoreProvider
 */
export function useLiveStore() {
  const { store } = useStore()

  // TODO: Expose sync connection state from adapter
  // For now, return store only - connection state will be added when
  // LiveStore adapter exposes it

  return {
    store,
    // syncConnected: store.adapter.syncBackend?.isConnected ?? false
  }
}

/**
 * Hook to query threads
 * @example
 * const threads = useThreads()
 * const activeThreads = useThreads({ status: 'active' })
 */
export function useThreads(where?: { id?: string; status?: string }): Thread[] {
  // Extract filter values for stable dependencies
  const whereId = where?.id
  const whereStatus = where?.status

  // Create a memoized query definition to avoid recreating it on every render
  const queryDef = useMemo(() => {
    const filter = whereId || whereStatus ? { id: whereId, status: whereStatus } : undefined
    const tableQuery = filter ? tables.threads.where(filter) : tables.threads
    return queryDb(tableQuery, { label: 'useThreads' })
  }, [whereId, whereStatus])

  const rows = useQuery(queryDef) as ThreadRow[]
  return useMemo(() => rows.map(rowToThread), [rows])
}

/**
 * Hook to query messages for a specific thread
 * @example
 * const messages = useMessages('thread-123')
 */
export function useMessages(threadId: string | null): Message[] {
  const queryDef = useMemo(() => {
    const tableQuery = threadId
      ? tables.messages.where({ thread_id: threadId }).orderBy('created_at', 'asc')
      : tables.messages.where({ thread_id: '__none__' }) // Return empty if no thread
    return queryDb(tableQuery, { label: `useMessages:${threadId || 'none'}` })
  }, [threadId])

  const rows = useQuery(queryDef) as MessageRow[]
  return useMemo(() => rows.map(rowToMessage), [rows])
}

/**
 * Hook to query all messages (use sparingly)
 */
export function useAllMessages(): Message[] {
  const queryDef = useMemo(() => queryDb(tables.messages, { label: 'useAllMessages' }), [])
  const rows = useQuery(queryDef) as MessageRow[]
  return useMemo(() => rows.map(rowToMessage), [rows])
}

/**
 * Hook to query approvals
 * @example
 * const pending = useApprovals({ status: 'pending' })
 */
export function useApprovals(where?: {
  id?: string
  status?: string
  thread_id?: string
}): Approval[] {
  // Extract filter values for stable dependencies
  const whereId = where?.id
  const whereStatus = where?.status
  const whereThreadId = where?.thread_id

  const queryDef = useMemo(() => {
    const filter =
      whereId || whereStatus || whereThreadId
        ? { id: whereId, status: whereStatus, thread_id: whereThreadId }
        : undefined
    const tableQuery = filter ? tables.approvals.where(filter) : tables.approvals
    return queryDb(tableQuery, { label: `useApprovals:${whereStatus || 'all'}` })
  }, [whereId, whereStatus, whereThreadId])

  const rows = useQuery(queryDef) as ApprovalRow[]
  return useMemo(() => rows.map(rowToApproval), [rows])
}

/**
 * Hook to query workers
 * @example
 * const onlineWorkers = useWorkers({ status: 'online' })
 */
export function useWorkers(where?: { id?: string; status?: string }): Worker[] {
  // Extract filter values for stable dependencies
  const whereId = where?.id
  const whereStatus = where?.status

  const queryDef = useMemo(() => {
    const filter = whereId || whereStatus ? { id: whereId, status: whereStatus } : undefined
    const tableQuery = filter ? tables.workers.where(filter) : tables.workers
    return queryDb(tableQuery, { label: `useWorkers:${whereStatus || 'all'}` })
  }, [whereId, whereStatus])

  const rows = useQuery(queryDef) as WorkerRow[]
  return useMemo(() => rows.map(rowToWorker), [rows])
}

/**
 * Hook to query tool calls
 * Returns properly typed ToolCall objects with camelCase properties
 *
 * @example
 * const threadCalls = useToolCalls({ thread_id: 'thread-123' })
 * const pendingCalls = useToolCalls({ status: 'pending' })
 * const specificCall = useToolCalls({ id: 'call-456' })
 */
export function useToolCalls(where?: {
  id?: string
  thread_id?: string
  status?: string
}): ToolCall[] {
  // Extract filter values for stable dependencies
  const whereId = where?.id
  const whereThreadId = where?.thread_id
  const whereStatus = where?.status

  const queryDef = useMemo(() => {
    const filter =
      whereId || whereThreadId || whereStatus
        ? { id: whereId, thread_id: whereThreadId, status: whereStatus }
        : undefined
    const tableQuery = filter ? tables.tool_calls.where(filter) : tables.tool_calls
    return queryDb(tableQuery, { label: `useToolCalls:${whereThreadId || 'all'}` })
  }, [whereId, whereThreadId, whereStatus])

  const rows = useQuery(queryDef) as ToolCallRow[]
  return useMemo(() => rows.map(rowToToolCall), [rows])
}
