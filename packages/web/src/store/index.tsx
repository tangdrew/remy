/**
 * Store for threads, messages, tasks, and approvals
 *
 * Uses Zero for reactive state management with real-time sync.
 * All queries use named queries defined in zero-queries.ts for:
 * - Type safety
 * - Server-side permission filtering (ready for future auth)
 * - Proper Zero sync protocol
 *
 * @see https://zero.rocicorp.dev/docs/queries
 */

import type { Message, Thread } from "@remy/core";
import type { Task } from "@remy/core/types/task";
import type { Habit, HabitEntry } from "@remy/core/types/habit";
import { useMemo } from "react";
import { useQuery, queries } from "./zero";

// ============================================================================
// Type conversion helpers
// ============================================================================

/**
 * Convert Zero thread row (snake_case, number timestamps) to Thread (camelCase, Date objects)
 */
function convertThread(row: any): Thread {
  return {
    id: row.id,
    title: row.title ?? null,
    status: row.status ?? "active",
    sourceType: row.source_type ?? "user",
    sourceId: row.source_id ?? null,
    isTitleGenerated: row.is_title_generated ?? false,
    toolConfig: row.tool_config ?? null,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
  };
}

/**
 * Convert Zero message row (snake_case, number timestamps) to Message (camelCase, Date objects)
 */
function convertMessage(row: any): Message {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as Message["role"],
    content: row.content,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  };
}

/**
 * Convert Zero task row (snake_case, number timestamps) to Task (camelCase, Date objects)
 */
function convertTask(row: any): Task {
  return {
    id: row.id,
    source: row.source ?? "web",
    sourceId: row.source_id ?? null,
    title: row.title,
    description: row.description ?? null,
    status: row.status ?? "inbox",
    priority: row.priority ?? 0,
    dueAt: row.due_at ? new Date(row.due_at) : null,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
    project: row.project ?? null,
    tags: row.tags ?? [],
    obsidianFile: row.obsidian_file ?? null,
    obsidianLine: row.obsidian_line ?? null,
    obsidianChecksum: row.obsidian_checksum ?? null,
    obsidianSyncedAt: row.obsidian_synced_at
      ? new Date(row.obsidian_synced_at)
      : null,
    threadId: row.thread_id ?? null,
    agentActionable: row.agent_actionable === 1,
    sortOrder: row.sort_order ?? null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
  };
}

/**
 * Convert Zero habit row (snake_case, number timestamps) to Habit (camelCase, Date objects)
 */
function convertHabit(row: any): Habit {
  // Parse frequency from database columns
  const frequency =
    row.frequency_type === "daily"
      ? { type: "daily" as const }
      : {
          type: "times_per_period" as const,
          count: row.frequency_count ?? 1,
          period: row.frequency_period ?? "week",
        };

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    frequency,
    trackingType: row.tracking_type ?? "boolean",
    targetValue: row.target_value ?? null,
    unit: row.unit ?? null,
    color: row.color ?? null,
    icon: row.icon ?? null,
    enabled: row.enabled ?? true,
    sortOrder: row.sort_order ?? "",
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
  };
}

/**
 * Convert Zero habit entry row (snake_case, number timestamps) to HabitEntry (camelCase, Date objects)
 */
function convertHabitEntry(row: any): HabitEntry {
  return {
    id: row.id,
    habitId: row.habit_id,
    date: row.date, // Already ISO string (YYYY-MM-DD)
    completed: row.completed ?? false,
    value: row.value ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  };
}

// ============================================================================
// Thread Hooks
// ============================================================================

/**
 * Hook to get all threads with automatic reactivity
 * Threads are ordered by updatedAt descending (most recent first)
 */
export function useThreads(): Thread[] {
  const [rows, result] = useQuery(queries.threads.all());

  // Debug logging
  console.log(`[useThreads] rows=${rows.length}, resultType=${result.type}`);

  return useMemo(() => {
    return rows.map(convertThread);
  }, [rows]);
}

/**
 * Hook to get a single thread by ID
 */
export function useThread(threadId: string): Thread | undefined {
  const [rows] = useQuery(queries.threads.byId({ id: threadId }));

  return useMemo(() => {
    if (rows.length === 0) return undefined;
    return convertThread(rows[0]);
  }, [rows]);
}

// ============================================================================
// Message Hooks
// ============================================================================

/**
 * Hook to get messages for a specific thread
 * Messages are ordered by createdAt ascending (oldest first)
 */
export function useThreadMessages(threadId: string) {
  const [rows, result] = useQuery(queries.messages.byThread({ threadId }));

  // Debug logging
  console.log(`[useThreadMessages] threadId=${threadId}, rows=${rows.length}, resultType=${result.type}`);
  if (rows.length > 0) {
    console.log(`[useThreadMessages] First row:`, rows[0]);
  }

  const messages = useMemo(() => {
    return rows.map(convertMessage);
  }, [rows]);

  // Return object matching the old interface for compatibility
  return {
    messages,
    isLoading: false, // Zero queries are always "loaded" (may be empty initially)
    refetch: () => {
      // No-op - Zero handles real-time sync automatically
      console.log("[Store] refetch() called - data is already synced via Zero");
    },
    addMessage: (_message: Message) => {
      // No-op - mutations should go through hub API
      console.log("[Store] addMessage() - messages should be added via hub API");
    },
  };
}

// ============================================================================
// Task Hooks
// ============================================================================

/**
 * Hook to get all tasks with automatic reactivity
 * Tasks are ordered by sortOrder (for manual ordering)
 */
export function useTasks(): Task[] {
  const [rows] = useQuery(queries.tasks.all());

  return useMemo(() => {
    return rows.map(convertTask);
  }, [rows]);
}

/**
 * Hook to get a single task by ID
 */
export function useTask(taskId: string): Task | undefined {
  const [rows] = useQuery(queries.tasks.byId({ id: taskId }));

  return useMemo(() => {
    if (rows.length === 0) return undefined;
    return convertTask(rows[0]);
  }, [rows]);
}

/**
 * Hook to get tasks by status
 */
export function useTasksByStatus(status: string): Task[] {
  const [rows] = useQuery(queries.tasks.byStatus({ status }));

  return useMemo(() => {
    return rows.map(convertTask);
  }, [rows]);
}

// ============================================================================
// Approval Hooks
// ============================================================================

/**
 * Hook to get all pending approvals
 */
export function useApprovals() {
  const [rows] = useQuery(queries.approvals.pending());

  return useMemo(() => {
    return rows;
  }, [rows]);
}

// ============================================================================
// Habit Hooks
// ============================================================================

/**
 * Hook to get all habits with automatic reactivity
 * Habits are ordered by sortOrder (for manual ordering)
 */
export function useHabits(): Habit[] {
  const [rows] = useQuery(queries.habits.all());

  return useMemo(() => {
    return rows.map(convertHabit);
  }, [rows]);
}

/**
 * Hook to get enabled habits only
 */
export function useEnabledHabits(): Habit[] {
  const [rows] = useQuery(queries.habits.enabled());

  return useMemo(() => {
    return rows.map(convertHabit);
  }, [rows]);
}

/**
 * Hook to get a single habit by ID
 */
export function useHabit(habitId: string): Habit | undefined {
  const [rows] = useQuery(queries.habits.byId({ id: habitId }));

  return useMemo(() => {
    if (rows.length === 0) return undefined;
    return convertHabit(rows[0]);
  }, [rows]);
}

// ============================================================================
// Habit Entry Hooks
// ============================================================================

/**
 * Hook to get entries for a specific habit
 * Entries are ordered by date descending (most recent first)
 */
export function useHabitEntries(habitId: string): HabitEntry[] {
  const [rows] = useQuery(queries.habitEntries.byHabit({ habitId }));

  return useMemo(() => {
    return rows.map(convertHabitEntry);
  }, [rows]);
}

/**
 * Hook to get entries for a specific habit within a date range
 */
export function useHabitEntriesInRange(
  habitId: string,
  startDate: string,
  endDate: string
): HabitEntry[] {
  const [rows] = useQuery(
    queries.habitEntries.byHabitAndDateRange({ habitId, startDate, endDate })
  );

  return useMemo(() => {
    return rows.map(convertHabitEntry);
  }, [rows]);
}

/**
 * Hook to get a single habit entry by ID
 */
export function useHabitEntry(entryId: string): HabitEntry | undefined {
  const [rows] = useQuery(queries.habitEntries.byId({ id: entryId }));

  return useMemo(() => {
    if (rows.length === 0) return undefined;
    return convertHabitEntry(rows[0]);
  }, [rows]);
}

/**
 * Hook to get entry for a specific habit and date
 */
export function useHabitEntryByDate(
  habitId: string,
  date: string
): HabitEntry | undefined {
  const [rows] = useQuery(
    queries.habitEntries.byHabitAndDate({ habitId, date })
  );

  return useMemo(() => {
    if (rows.length === 0) return undefined;
    return convertHabitEntry(rows[0]);
  }, [rows]);
}

// ============================================================================
// Legacy exports (for backward compatibility)
// ============================================================================

/**
 * Initialize the store connection
 * @deprecated No longer needed - Zero client initializes automatically
 */
export async function initializeStore(): Promise<void> {
  console.log(
    "[Store] initializeStore() is deprecated - Zero handles initialization"
  );
}

/**
 * Insert a thread (legacy - now handled via hub)
 * @deprecated Use hub API to create threads
 */
export function insertThread(_thread: Thread) {
  console.warn(
    "[Store] insertThread() is deprecated - threads are synced via Zero"
  );
}

/**
 * Update a thread (legacy - now handled via hub)
 * @deprecated Use hub API to update threads
 */
export function updateThread(_threadId: string, _updates: Partial<Thread>) {
  console.warn(
    "[Store] updateThread() is deprecated - threads are synced via Zero"
  );
}

/**
 * Delete a thread (legacy - now handled via hub)
 * @deprecated Use hub API to delete threads
 */
export function deleteThread(_threadId: string) {
  console.warn(
    "[Store] deleteThread() is deprecated - threads are synced via Zero"
  );
}

/**
 * Insert a message (legacy - now handled via hub)
 * @deprecated Use hub API to send messages
 */
export function insertMessage(_message: Message) {
  console.warn(
    "[Store] insertMessage() is deprecated - messages are synced via Zero"
  );
}

/**
 * Add a message to the local state (for optimistic updates)
 * @deprecated Optimistic updates are handled by Zero
 */
export function addMessageToState(
  _setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
  _message: Message
) {
  console.warn("[Store] addMessageToState() is deprecated");
}
