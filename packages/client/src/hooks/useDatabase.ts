/**
 * Zero Sync Database Hook for Remy Client
 *
 * ⚠️ DEPRECATED: This file is non-functional and will be removed.
 * Use Zero client from packages/web/src/store/zero.tsx instead.
 *
 * Previously provided reactive queries backed by Durable Streams.
 * Now replaced by Zero (@rocicorp/zero) which uses Postgres logical replication.
 */

import type { Approval, Message, Thread, ToolCall, Worker } from '@remy/core'
import { useCallback, useEffect, useState } from 'react'
import { getDB } from '../store'

/**
 * Database row types (snake_case from state schema)
 * These match the state schema definitions in @remy/core/state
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
    isTitleGenerated: false, // Default value - this hook is deprecated
    toolConfig: null, // Default value - this hook is deprecated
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
 * Generic hook for subscribing to Zero collection changes
 * Uses subscribeChanges for reactivity in TUI
 */
function useCollectionQuery<TRow, TResult>(
  collectionName: 'threads' | 'messages' | 'approvals' | 'workers' | 'toolCalls',
  filter: (row: TRow) => boolean,
  transform: (row: TRow) => TResult,
  sortFn?: (a: TResult, b: TResult) => number
): TResult[] {
  const [data, setData] = useState<TResult[]>([])

  useEffect(() => {
    const db = getDB()
    // Type assertion needed because db.collections is a dynamic object
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const collection = db.collections[collectionName] as any

    // Initial data load
    const loadData = () => {
      const rows = Array.from(collection.values()) as TRow[]
      const filtered = rows.filter(filter)
      const transformed = filtered.map(transform)
      const sorted = sortFn ? transformed.sort(sortFn) : transformed
      setData(sorted)
    }

    loadData()

    // Subscribe to changes - returns a CollectionSubscription with unsubscribe method
    const subscription = collection.subscribeChanges(() => {
      loadData()
    })

    // Return cleanup function
    return () => {
      subscription.unsubscribe()
    }
  }, [collectionName, filter, transform, sortFn])

  return data
}

/**
 * Hook to query threads
 * @example
 * const threads = useThreads()
 * const activeThreads = useThreads({ status: 'active' })
 */
export function useThreads(where?: { id?: string; status?: string }): Thread[] {
  const filter = useCallback(
    (row: ThreadRow) => {
      if (where?.id && row.id !== where.id) return false
      if (where?.status && row.status !== where.status) return false
      return true
    },
    [where?.id, where?.status]
  )

  const sortFn = useCallback(
    (a: Thread, b: Thread) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    []
  )

  return useCollectionQuery('threads', filter, rowToThread, sortFn)
}

/**
 * Hook to query messages for a specific thread
 * @example
 * const messages = useMessages('thread-123')
 */
export function useMessages(threadId: string | null): Message[] {
  const filter = useCallback(
    (row: MessageRow) => {
      if (!threadId) return false
      return row.thread_id === threadId
    },
    [threadId]
  )

  const sortFn = useCallback(
    (a: Message, b: Message) => a.createdAt.getTime() - b.createdAt.getTime(),
    []
  )

  return useCollectionQuery('messages', filter, rowToMessage, sortFn)
}

/**
 * Hook to query all messages (use sparingly)
 */
export function useAllMessages(): Message[] {
  const filter = useCallback(() => true, [])
  return useCollectionQuery('messages', filter, rowToMessage)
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
  const filter = useCallback(
    (row: ApprovalRow) => {
      if (where?.id && row.id !== where.id) return false
      if (where?.status && row.status !== where.status) return false
      if (where?.thread_id && row.thread_id !== where.thread_id) return false
      return true
    },
    [where?.id, where?.status, where?.thread_id]
  )

  return useCollectionQuery('approvals', filter, rowToApproval)
}

/**
 * Hook to query workers
 * @example
 * const onlineWorkers = useWorkers({ status: 'online' })
 */
export function useWorkers(where?: { id?: string; status?: string }): Worker[] {
  const filter = useCallback(
    (row: WorkerRow) => {
      if (where?.id && row.id !== where.id) return false
      if (where?.status && row.status !== where.status) return false
      return true
    },
    [where?.id, where?.status]
  )

  return useCollectionQuery('workers', filter, rowToWorker)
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
  const filter = useCallback(
    (row: ToolCallRow) => {
      if (where?.id && row.id !== where.id) return false
      if (where?.thread_id && row.thread_id !== where.thread_id) return false
      if (where?.status && row.status !== where.status) return false
      return true
    },
    [where?.id, where?.thread_id, where?.status]
  )

  return useCollectionQuery('toolCalls', filter, rowToToolCall)
}
