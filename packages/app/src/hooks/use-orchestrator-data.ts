/**
 * Hook to get all data needed for the Orchestrator view
 * Fetches tasks with "today" status and all their threads in batch
 *
 * Linear-style columns:
 * - Planning: Tasks with planning threads
 * - Todo: Tasks not yet started (idle, no threads)
 * - In Progress: Tasks with active threads running
 * - In Review: Tasks blocked waiting on human input
 * - Done: Tasks completed today
 */

import { useMemo } from "react";
import { startOfDay } from "date-fns";
import { queries, useQuery } from "@/store/zero";
import {
	getTaskExecutionState,
	getThreadCounts,
} from "./use-task-execution-state";
import type { Task } from "@/types/task";
import type { Thread, TaskExecutionState, ThreadWaitingType } from "@/types/thread";

interface TaskWithExecution extends Task {
	executionState: TaskExecutionState;
	threads: Thread[];
	threadCounts: ReturnType<typeof getThreadCounts>;
}

interface OrchestratorData {
	/** Tasks with planning threads */
	planningTasks: TaskWithExecution[];
	/** Tasks not started (idle with no threads) */
	todoTasks: TaskWithExecution[];
	/** Tasks with active threads running */
	inProgressTasks: TaskWithExecution[];
	/** Tasks blocked waiting on human input */
	inReviewTasks: TaskWithExecution[];
	/** Tasks completed today */
	doneTasks: TaskWithExecution[];
	/** All waiting threads across all tasks */
	allWaitingThreads: Thread[];
	/** Count of threads needing attention */
	waitingThreadCount: number;
}

export function useOrchestratorData(): OrchestratorData {
	// Get all "today" tasks
	const [taskRows] = useQuery(queries.tasks.today());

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
	const [threadRows] = useQuery(queries.threads.byTaskIds({ taskIds: allTaskIds }));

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
			};

			const existing = threadsMap.get(row.task_id) || [];
			existing.push(thread);
			threadsMap.set(row.task_id, existing);
		}

		// Helper to convert task row to TaskWithExecution
		const toTaskWithExecution = (row: (typeof taskRows)[0]): TaskWithExecution => {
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

		// Convert today's tasks
		const todayTasks = taskRows.map(toTaskWithExecution);

		// Group by execution state (Linear-style columns)
		// Planning: tasks with at least one planning thread
		const planning = todayTasks.filter((t) =>
			t.threads.some((thread) => thread.status === "planning"),
		);
		const inReview = todayTasks.filter((t) => t.executionState === "blocked");
		const inProgress = todayTasks.filter((t) => t.executionState === "active");
		// Todo: only tasks that aren't in planning, active, or blocked state
		const todo = todayTasks.filter(
			(t) =>
				t.executionState === "idle" &&
				!t.threads.some((thread) => thread.status === "planning"),
		);

		// Convert done tasks
		const done = doneTaskRows.map(toTaskWithExecution);

		// Collect all waiting threads
		const allWaiting: Thread[] = [];
		for (const task of todayTasks) {
			for (const thread of task.threads) {
				if (thread.status === "waiting") {
					allWaiting.push(thread);
				}
			}
		}

		return {
			planningTasks: planning,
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
