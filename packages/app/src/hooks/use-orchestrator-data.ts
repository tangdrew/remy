/**
 * Hook to get all data needed for the Orchestrator view
 * Fetches all incomplete tasks and their threads
 *
 * Linear-style columns based on execution state:
 * - Todo: Tasks not yet started (idle - no threads or all completed)
 * - In Progress: Tasks with active AI work (planning OR active threads)
 * - In Review: Tasks blocked waiting on human input (waiting threads)
 * - Done: Tasks completed today
 *
 * The "In Progress" state includes a sub-state machine:
 *   planning → active → (loops back if waiting resolved)
 */

import { startOfDay } from "date-fns";
import { useMemo } from "react";
import { queries, useQuery } from "@/store/zero";
import type { Task } from "@/types/task";
import type {
	TaskExecutionState,
	Thread,
	ThreadWaitingType,
} from "@/types/thread";
import {
	getTaskExecutionState,
	getThreadCounts,
} from "./use-task-execution-state";

interface TaskWithExecution extends Task {
	executionState: TaskExecutionState;
	threads: Thread[];
	threadCounts: ReturnType<typeof getThreadCounts>;
}

interface OrchestratorData {
	/** Tasks not started (idle - no threads or all completed) */
	todoTasks: TaskWithExecution[];
	/** Tasks with active AI work (planning OR active threads) */
	inProgressTasks: TaskWithExecution[];
	/** Tasks blocked waiting on human input (waiting threads) */
	inReviewTasks: TaskWithExecution[];
	/** Tasks completed today */
	doneTasks: TaskWithExecution[];
	/** All waiting threads across all tasks */
	allWaitingThreads: Thread[];
	/** Count of threads needing attention */
	waitingThreadCount: number;
}

export function useOrchestratorData(): OrchestratorData {
	// Get all incomplete tasks (any status except 'done')
	const [taskRows] = useQuery(queries.tasks.incomplete());

	// Get tasks completed today for the Done column
	const todayStartMs = useMemo(() => startOfDay(new Date()).getTime(), []);
	const [doneTaskRows] = useQuery(
		queries.tasks.completedToday({ todayStartMs }),
	);

	// Get task IDs for batch thread query (include done tasks for thread info)
	const allTaskIds = useMemo(() => {
		const ids = new Set<string>();
		for (const t of taskRows) ids.add(t.id);
		for (const t of doneTaskRows) ids.add(t.id);
		return Array.from(ids);
	}, [taskRows, doneTaskRows]);

	// Batch fetch all threads for all tasks
	const [threadRows] = useQuery(
		queries.threads.byTaskIds({ taskIds: allTaskIds }),
	);

	// Convert and group data
	const data = useMemo(() => {
		// Convert thread rows to Thread objects
		const threadsMap = new Map<string, Thread[]>();

		for (const row of threadRows) {
			if (!row.task_id) continue;

			const thread: Thread = {
				id: row.id,
				title: row.title || "Untitled Thread",
				preview: "",
				status: (row.status ?? "active") as Thread["status"],
				messageCount: 0,
				createdAt: new Date(row.created_at ?? 0),
				updatedAt: new Date(row.updated_at ?? 0),
				taskId: row.task_id ?? undefined,
				waitingReason: row.waiting_reason ?? undefined,
				waitingSince: row.waiting_since
					? new Date(row.waiting_since)
					: undefined,
				waitingType: row.waiting_type as ThreadWaitingType | undefined,
				// AI Task Assignment fields
				plan: row.plan as unknown as Thread["plan"],
				planApprovedAt: row.plan_approved_at
					? new Date(row.plan_approved_at)
					: undefined,
				assignedAt: row.assigned_at ? new Date(row.assigned_at) : undefined,
				assignedBy: row.assigned_by as Thread["assignedBy"],
			};

			const existing = threadsMap.get(row.task_id) || [];
			existing.push(thread);
			threadsMap.set(row.task_id, existing);
		}

		// Helper to convert task row to TaskWithExecution
		const toTaskWithExecution = (
			row: (typeof taskRows)[0],
		): TaskWithExecution => {
			const threads = threadsMap.get(row.id) || [];
			const task: Task = {
				id: row.id,
				title: row.title,
				description: row.description ?? undefined,
				dueDate: row.due_at ? new Date(row.due_at) : undefined,
				scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : undefined,
				priority:
					row.priority === 3 ? "high" : row.priority === 2 ? "medium" : "low",
				status: (row.status ?? "today") as Task["status"],
				tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
				agentActionable: row.agent_actionable === 1,
				completed: row.status === "done",
				completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
				createdAt: new Date(row.created_at ?? 0),
				sortOrder: row.sort_order ?? null,
			};

			return {
				...task,
				executionState: getTaskExecutionState(threads),
				threads,
				threadCounts: getThreadCounts(threads),
			};
		};

		// Convert all incomplete tasks
		const allTasks = taskRows.map(toTaskWithExecution);

		// Group by execution state (Linear-style columns)
		// Planning threads are now considered "active" in getTaskExecutionState,
		// so they'll show in "In Progress" column
		const inProgress = allTasks.filter((t) => t.executionState === "active");
		const inReview = allTasks.filter((t) => t.executionState === "blocked");
		const todo = allTasks.filter((t) => t.executionState === "idle");

		// Convert done tasks (completed today)
		const done = doneTaskRows.map(toTaskWithExecution);

		// Collect all waiting threads
		const allWaiting: Thread[] = [];
		for (const task of allTasks) {
			for (const thread of task.threads) {
				if (thread.status === "waiting") {
					allWaiting.push(thread);
				}
			}
		}

		return {
			todoTasks: todo,
			inProgressTasks: inProgress,
			inReviewTasks: inReview,
			doneTasks: done,
			allWaitingThreads: allWaiting,
			waitingThreadCount: allWaiting.length,
		};
	}, [taskRows, doneTaskRows, threadRows]);

	return data;
}

// Re-export the TaskWithExecution type for components
export type { TaskWithExecution };
