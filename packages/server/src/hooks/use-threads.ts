/**
 * useThreads hook
 * Queries threads from Zero with real-time reactivity
 */

import { useQuery } from '@rocicorp/zero/react'
import { queries } from '@remy/hub/db/zero-queries'

/**
 * Get all threads, sorted by most recent first
 */
export function useThreads() {
  const [threads] = useQuery(queries.threads.all())

  return (threads ?? []).map((thread) => ({
    ...thread,
    // Convert timestamps to Date objects for consistency with web client
    createdAt: thread.created_at ? new Date(thread.created_at) : new Date(),
    updatedAt: thread.updated_at ? new Date(thread.updated_at) : new Date(),
  }))
}

/**
 * Get a single thread by ID
 */
export function useThread(threadId: string) {
  const [threads] = useQuery(queries.threads.byId({ id: threadId }))
  const thread = threads?.[0]

  if (!thread) return null

  return {
    ...thread,
    createdAt: thread.created_at ? new Date(thread.created_at) : new Date(),
    updatedAt: thread.updated_at ? new Date(thread.updated_at) : new Date(),
  }
}
