/**
 * Zero Named Queries
 *
 * Defines all queries that can be executed against the Zero-synced data.
 * These queries run on both client (for instant results) and server (for authoritative data).
 *
 * Following Zero's recommended pattern:
 * - Use defineQuery() with validators for type-safe arguments
 * - Use context (ctx) for user-specific filtering (ready for future auth)
 * - Server can add permission filters that client doesn't see
 *
 * @see https://zero.rocicorp.dev/docs/queries
 */

import { defineQueries, defineQuery } from '@rocicorp/zero'
import { z } from 'zod'
import { zql } from './zero-schema.generated'

// ============================================================================
// Context Type
// ============================================================================

/**
 * Zero context passed to all queries.
 * Currently contains a placeholder userID - when we add auth,
 * this will contain the authenticated user's ID and role.
 */
export type ZeroContext = {
  userID: string
  // Future: role, permissions, etc.
}

// Register context type with Zero
declare module '@rocicorp/zero' {
  interface DefaultTypes {
    context: ZeroContext
  }
}

// ============================================================================
// Thread Queries
// ============================================================================

const threadQueries = {
  /**
   * Get all threads, ordered by most recently updated
   * Future: Filter by user access permissions
   */
  all: defineQuery(
    // No args needed - context provides user filtering when needed
    () => zql.threads.orderBy('updated_at', 'desc')
  ),

  /**
   * Get a single thread by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.threads.where('id', id).limit(1)
  ),

  /**
   * Get threads by status
   */
  byStatus: defineQuery(z.object({ status: z.string() }), ({ args: { status } }) =>
    zql.threads.where('status', status).orderBy('updated_at', 'desc')
  ),
}

// ============================================================================
// Message Queries
// ============================================================================

const messageQueries = {
  /**
   * Get messages for a specific thread, ordered by creation time
   */
  byThread: defineQuery(z.object({ threadId: z.string() }), ({ args: { threadId } }) =>
    zql.messages.where('thread_id', threadId).orderBy('created_at', 'asc')
  ),
}

// ============================================================================
// Message Part Queries
// ============================================================================

const messagePartQueries = {
  /**
   * Get message parts for a specific message, ordered by part_index
   */
  byMessage: defineQuery(z.object({ messageId: z.string() }), ({ args: { messageId } }) =>
    zql.messageParts.where('message_id', messageId).orderBy('part_index', 'asc')
  ),
}

// ============================================================================
// Task Queries
// ============================================================================

const taskQueries = {
  /**
   * Get all tasks, ordered by sort order
   * Future: Filter by user ownership
   */
  all: defineQuery(() => zql.tasks.orderBy('sort_order', 'asc')),

  /**
   * Get a single task by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.tasks.where('id', id).limit(1)
  ),

  /**
   * Get tasks by status
   */
  byStatus: defineQuery(z.object({ status: z.string() }), ({ args: { status } }) =>
    zql.tasks.where('status', status).orderBy('sort_order', 'asc')
  ),

  /**
   * Get tasks that are not done (for active task views)
   */
  active: defineQuery(() =>
    zql.tasks
      .where(({ cmp, or }) =>
        or(cmp('status', 'inbox'), cmp('status', 'todo'), cmp('status', 'in_progress'))
      )
      .orderBy('sort_order', 'asc')
  ),
}

// ============================================================================
// Approval Queries
// ============================================================================

const approvalQueries = {
  /**
   * Get all pending approvals, ordered by creation time (newest first)
   */
  pending: defineQuery(() =>
    zql.approvals.where('status', 'pending').orderBy('created_at', 'desc')
  ),

  /**
   * Get approvals for a specific thread
   */
  byThread: defineQuery(z.object({ threadId: z.string() }), ({ args: { threadId } }) =>
    zql.approvals.where('thread_id', threadId).orderBy('created_at', 'desc')
  ),
}

// ============================================================================
// Schedule Queries
// ============================================================================

const scheduleQueries = {
  /**
   * Get all schedules
   */
  all: defineQuery(() => zql.schedules.orderBy('name', 'asc')),

  /**
   * Get enabled schedules
   */
  enabled: defineQuery(() => zql.schedules.where('enabled', true).orderBy('next_run_at', 'asc')),

  /**
   * Get a single schedule by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.schedules.where('id', id).limit(1)
  ),
}

// ============================================================================
// Schedule Run Queries
// ============================================================================

const scheduleRunQueries = {
  /**
   * Get runs for a specific schedule
   */
  bySchedule: defineQuery(
    z.object({ scheduleId: z.string(), limit: z.number().optional() }),
    ({ args: { scheduleId, limit } }) => {
      let q = zql.scheduleRuns.where('schedule_id', scheduleId).orderBy('started_at', 'desc')
      if (limit) {
        q = q.limit(limit)
      }
      return q
    }
  ),

  /**
   * Get recent runs across all schedules
   */
  recent: defineQuery(z.object({ limit: z.number().optional() }), ({ args: { limit } }) => {
    let q = zql.scheduleRuns.orderBy('started_at', 'desc')
    if (limit) {
      q = q.limit(limit)
    }
    return q
  }),
}

// ============================================================================
// Worker Queries
// ============================================================================

const workerQueries = {
  /**
   * Get all workers
   */
  all: defineQuery(() => zql.workers.orderBy('created_at', 'desc')),

  /**
   * Get online workers
   */
  online: defineQuery(() =>
    zql.workers.where('status', 'online').orderBy('last_heartbeat', 'desc')
  ),

  /**
   * Get a single worker by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.workers.where('id', id).limit(1)
  ),
}

// ============================================================================
// Tool Call Queries
// ============================================================================

const toolCallQueries = {
  /**
   * Get tool calls for a specific thread
   */
  byThread: defineQuery(z.object({ threadId: z.string() }), ({ args: { threadId } }) =>
    zql.toolCalls.where('thread_id', threadId).orderBy('created_at', 'asc')
  ),

  /**
   * Get pending tool calls (waiting for execution)
   */
  pending: defineQuery(() => zql.toolCalls.where('status', 'pending').orderBy('created_at', 'asc')),
}

// ============================================================================
// Habit Queries
// ============================================================================

const habitQueries = {
  /**
   * Get all habits, ordered by sort order
   */
  all: defineQuery(() => zql.habits.orderBy('sort_order', 'asc')),

  /**
   * Get enabled habits only
   */
  enabled: defineQuery(() => zql.habits.where('enabled', true).orderBy('sort_order', 'asc')),

  /**
   * Get a single habit by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.habits.where('id', id).limit(1)
  ),
}

// ============================================================================
// Habit Entry Queries
// ============================================================================

const habitEntryQueries = {
  /**
   * Get all habit entries, ordered by date descending
   */
  all: defineQuery(() => zql.habitEntries.orderBy('date', 'desc')),

  /**
   * Get entries for a specific habit, ordered by date descending
   */
  byHabit: defineQuery(z.object({ habitId: z.string() }), ({ args: { habitId } }) =>
    zql.habitEntries.where('habit_id', habitId).orderBy('date', 'desc')
  ),

  /**
   * Get entries for a specific habit within a date range
   */
  byHabitAndDateRange: defineQuery(
    z.object({
      habitId: z.string(),
      startDate: z.string(), // ISO date string (YYYY-MM-DD)
      endDate: z.string(), // ISO date string (YYYY-MM-DD)
    }),
    ({ args: { habitId, startDate, endDate } }) =>
      zql.habitEntries
        .where(({ cmp, and }) =>
          and(cmp('habit_id', habitId), cmp('date', '>=', startDate), cmp('date', '<=', endDate))
        )
        .orderBy('date', 'asc')
  ),

  /**
   * Get a single entry by ID
   */
  byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
    zql.habitEntries.where('id', id).limit(1)
  ),

  /**
   * Get entry for a specific habit and date
   */
  byHabitAndDate: defineQuery(
    z.object({ habitId: z.string(), date: z.string() }),
    ({ args: { habitId, date } }) =>
      zql.habitEntries
        .where(({ cmp, and }) => and(cmp('habit_id', habitId), cmp('date', date)))
        .limit(1)
  ),
}

// ============================================================================
// Export Query Registry
// ============================================================================

/**
 * All queries registered with Zero.
 * Use these with useQuery() on the client and handleQueryRequest() on the server.
 */
export const queries = defineQueries({
  threads: threadQueries,
  messages: messageQueries,
  messageParts: messagePartQueries,
  tasks: taskQueries,
  approvals: approvalQueries,
  schedules: scheduleQueries,
  scheduleRuns: scheduleRunQueries,
  workers: workerQueries,
  toolCalls: toolCallQueries,
  habits: habitQueries,
  habitEntries: habitEntryQueries,
})

// Export individual query groups for convenience
export {
  threadQueries,
  messageQueries,
  messagePartQueries,
  taskQueries,
  approvalQueries,
  scheduleQueries,
  scheduleRunQueries,
  workerQueries,
  toolCallQueries,
  habitQueries,
  habitEntryQueries,
}
