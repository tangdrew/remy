/**
 * LiveStore Hook for Remy Client
 *
 * Provides access to the LiveStore instance and reactive queries
 * for threads, messages, approvals, and workers.
 */

import { useStore } from "@livestore/react";
import { tables } from "@remy/hub/db";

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
function useQuery(query: any) {
  const { store } = useStore();
  return (store as any).useQuery(query);
}

/**
 * Hook to query threads
 * @example
 * const threads = useThreads()
 * const activeThreads = useThreads({ status: 'active' })
 */
export function useThreads(where?: { id?: string; status?: string }) {
  const query = where ? tables.threads.where(where) : tables.threads;
  return useQuery(query);
}

/**
 * Hook to query messages for a specific thread
 * @example
 * const messages = useMessages('thread-123')
 */
export function useMessages(threadId: string) {
  return useQuery(tables.messages.where({ thread_id: threadId }));
}

/**
 * Hook to query all messages (use sparingly)
 */
export function useAllMessages() {
  return useQuery(tables.messages);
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
}) {
  const query = where ? tables.approvals.where(where) : tables.approvals;
  return useQuery(query);
}

/**
 * Hook to query workers
 * @example
 * const onlineWorkers = useWorkers({ status: 'online' })
 */
export function useWorkers(where?: { id?: string; status?: string }) {
  const query = where ? tables.workers.where(where) : tables.workers;
  return useQuery(query);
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
