/**
 * Hook to compute a task's execution state from its threads
 *
 * Execution states:
 * - idle: No threads, or all threads completed
 * - active: At least one thread is active OR planning (AI work in progress)
 * - blocked: No active threads, at least one waiting
 *
 * The "In Progress" column shows all active states including planning,
 * which is part of the AI execution sub-state machine:
 *   planning → active → waiting → resolved
 */

import { useMemo } from "react";
import type { TaskExecutionState, Thread } from "@/types/thread";

export function getTaskExecutionState(threads: Thread[]): TaskExecutionState {
	if (threads.length === 0) return "idle";

	// Planning is considered active - it's part of the AI execution flow
	const hasActive = threads.some(
		(t) => t.status === "active" || t.status === "planning",
	);
	const hasWaiting = threads.some((t) => t.status === "waiting");
	const allCompleted = threads.every(
		(t) => t.status === "resolved" || t.status === "archived",
	);

	if (hasActive) return "active";
	if (hasWaiting) return "blocked";
	if (allCompleted) return "idle";

	return "idle";
}

export function useTaskExecutionState(threads: Thread[]): TaskExecutionState {
	return useMemo(() => getTaskExecutionState(threads), [threads]);
}

/**
 * Get thread counts for display
 */
export function getThreadCounts(threads: Thread[]) {
	return {
		planning: threads.filter((t) => t.status === "planning").length,
		active: threads.filter((t) => t.status === "active").length,
		waiting: threads.filter((t) => t.status === "waiting").length,
		completed: threads.filter(
			(t) => t.status === "resolved" || t.status === "archived",
		).length,
		total: threads.length,
	};
}
