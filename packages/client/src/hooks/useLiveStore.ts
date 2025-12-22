/**
 * LiveStore Hook for Remy Client
 *
 * Provides access to the LiveStore instance and reactive queries
 * for threads, messages, approvals, and workers.
 */

import { useStore } from "@livestore/react";
import { tables } from "@remy/hub/db";
import type { Thread, Message, Approval, Worker } from "@remy/core";
import { useMemo } from "react";

/**
 * Database row types (snake_case from SQLite)
 */
interface ThreadRow {
  readonly id: string;
  readonly title: string | null;
  readonly status: string;
  readonly source_type: string;
  readonly source_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

interface MessageRow {
  readonly id: string;
  readonly thread_id: string;
  readonly role: string;
  readonly content: string;
  readonly created_at: string;
}

interface ApprovalRow {
  readonly id: string;
  readonly thread_id: string;
  readonly call_id: string;
  readonly tool: string;
  readonly arguments: string; // JSON string
  readonly summary: string | null;
  readonly status: string;
  readonly decided_by: string | null;
  readonly decided_at: string | null;
  readonly expires_at: string | null;
  readonly created_at: string;
}

interface WorkerRow {
  readonly id: string;
  readonly name: string | null;
  readonly secret_hash: string;
  readonly platform: string | null; // JSON string
  readonly capabilities: string | null; // JSON string array
  readonly tools: string | null; // JSON string
  readonly status: string;
  readonly last_heartbeat: string | null;
  readonly created_at: string;
}

/**
 * Transform database rows to TypeScript types
 */
function rowToThread(row: ThreadRow): Thread {
  return {
    id: row.id,
    title: row.title,
    status: row.status as Thread["status"],
    sourceType: row.source_type as Thread["sourceType"],
    sourceId: row.source_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

function rowToMessage(row: MessageRow): Message {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as Message["role"],
    content: row.content,
    createdAt: new Date(row.created_at),
  };
}

function rowToApproval(row: ApprovalRow): Approval {
  return {
    id: row.id,
    threadId: row.thread_id,
    callId: row.call_id,
    tool: row.tool,
    arguments: JSON.parse(row.arguments),
    summary: row.summary,
    status: row.status as Approval["status"],
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  };
}

function rowToWorker(row: WorkerRow): Worker {
  return {
    id: row.id,
    name: row.name,
    secretHash: row.secret_hash,
    platform: row.platform ? JSON.parse(row.platform) : null,
    capabilities: row.capabilities ? JSON.parse(row.capabilities) : [],
    tools: row.tools ? JSON.parse(row.tools) : null,
    status: row.status as Worker["status"],
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  };
}

/**
 * Hook to access the LiveStore instance
 * Must be used within a LiveStoreProvider
 */
export function useLiveStore() {
  const { store } = useStore();
  return { store };
}

/**
 * Helper to safely use queries with useQuery
 * Casts the query to any to work around type compatibility issues
 */
function useQuery<T>(query: any): T[] {
  const { store } = useStore();
  return (store as any).useQuery(query);
}

/**
 * Hook to query threads
 * @example
 * const threads = useThreads()
 * const activeThreads = useThreads({ status: 'active' })
 */
export function useThreads(where?: { id?: string; status?: string }): Thread[] {
  const query = where ? tables.threads.where(where) : tables.threads;
  const rows = useQuery<ThreadRow>(query);
  return useMemo(() => rows.map(rowToThread), [rows]);
}

/**
 * Hook to query messages for a specific thread
 * @example
 * const messages = useMessages('thread-123')
 */
export function useMessages(threadId: string | null): Message[] {
  const query = threadId
    ? tables.messages
        .where({ thread_id: threadId })
        .orderBy("created_at", "asc")
    : tables.messages.where({ thread_id: "__none__" }); // Return empty if no thread
  const rows = useQuery<MessageRow>(query);
  return useMemo(() => rows.map(rowToMessage), [rows]);
}

/**
 * Hook to query all messages (use sparingly)
 */
export function useAllMessages(): Message[] {
  const rows = useQuery<MessageRow>(tables.messages);
  return useMemo(() => rows.map(rowToMessage), [rows]);
}

/**
 * Hook to query approvals
 * @example
 * const pending = useApprovals({ status: 'pending' })
 */
export function useApprovals(where?: {
  id?: string;
  status?: string;
  thread_id?: string;
}): Approval[] {
  const query = where ? tables.approvals.where(where) : tables.approvals;
  const rows = useQuery<ApprovalRow>(query);
  return useMemo(() => rows.map(rowToApproval), [rows]);
}

/**
 * Hook to query workers
 * @example
 * const onlineWorkers = useWorkers({ status: 'online' })
 */
export function useWorkers(where?: { id?: string; status?: string }): Worker[] {
  const query = where ? tables.workers.where(where) : tables.workers;
  const rows = useQuery<WorkerRow>(query);
  return useMemo(() => rows.map(rowToWorker), [rows]);
}

/**
 * Hook to query tool calls
 * @example
 * const calls = useToolCalls({ thread_id: 'thread-123' })
 */
export function useToolCalls(where?: {
  id?: string;
  thread_id?: string;
  status?: string;
}) {
  const query = where ? tables.tool_calls.where(where) : tables.tool_calls;
  return useQuery(query);
}
