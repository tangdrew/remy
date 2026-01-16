/**
 * Hook to get all threads for a specific task
 * Returns threads grouped by status for easy display
 *
 * Thread status groups:
 * - planningThreads: Threads with generated plan awaiting approval
 * - activeThreads: Threads actively executing (includes planning for legacy compat)
 * - waitingThreads: Threads blocked waiting for human input
 * - completedThreads: Resolved or archived threads
 */

import { useMemo } from "react";
import { generateId } from "@/lib/hub-client";
import { mutators, queries, useQuery, useZero } from "@/store/zero";
import type { Thread, ThreadStatus, ThreadWaitingType } from "@/types/thread";

interface UseThreadsByTaskResult {
	threads: Thread[];
	planningThreads: Thread[];
	activeThreads: Thread[];
	waitingThreads: Thread[];
	completedThreads: Thread[];
	createThread: (title: string, initialPrompt?: string) => Promise<Thread>;
	setThreadWaiting: (
		threadId: string,
		reason: string,
		type: ThreadWaitingType,
	) => Promise<void>;
	resumeThread: (threadId: string) => Promise<void>;
	approvePlan: (threadId: string) => Promise<void>;
	rejectPlan: (threadId: string) => Promise<void>;
	isLoading: boolean;
}

export function useThreadsByTask(taskId: string): UseThreadsByTaskResult {
	const zero = useZero();
	const [threadRows] = useQuery(queries.threads.byTaskId({ taskId }));

	// Convert Zero rows to Thread objects
	const threads = useMemo(() => {
		return threadRows.map((row) => ({
			id: row.id,
			title: row.title || "Untitled Thread",
			preview: "",
			status: (row.status ?? "active") as ThreadStatus,
			messageCount: 0, // Will be populated separately if needed
			createdAt: new Date(row.created_at ?? 0),
			updatedAt: new Date(row.updated_at ?? 0),
			taskId: row.task_id ?? undefined,
			waitingReason: row.waiting_reason ?? undefined,
			waitingSince: row.waiting_since ? new Date(row.waiting_since) : undefined,
			waitingType: row.waiting_type as ThreadWaitingType | undefined,
			// AI Task Assignment fields
			plan: row.plan as unknown as Thread["plan"],
			planApprovedAt: row.plan_approved_at
				? new Date(row.plan_approved_at)
				: undefined,
			assignedAt: row.assigned_at ? new Date(row.assigned_at) : undefined,
			assignedBy: row.assigned_by as Thread["assignedBy"],
		}));
	}, [threadRows]);

	// Group threads by status
	const planningThreads = useMemo(
		() => threads.filter((t) => t.status === "planning"),
		[threads],
	);

	const activeThreads = useMemo(
		() => threads.filter((t) => t.status === "active"),
		[threads],
	);

	const waitingThreads = useMemo(
		() => threads.filter((t) => t.status === "waiting"),
		[threads],
	);

	const completedThreads = useMemo(
		() =>
			threads.filter((t) => t.status === "resolved" || t.status === "archived"),
		[threads],
	);

	const createThread = async (
		title: string,
		_initialPrompt?: string,
	): Promise<Thread> => {
		const id = generateId("thread");
		const timestamp = Date.now();

		await zero.mutate(
			mutators.threads.createForTask({
				id,
				taskId,
				title,
				source_type: "user",
				timestamp,
			}),
		);

		// Return the created thread
		return {
			id,
			title,
			preview: "",
			status: "active",
			messageCount: 0,
			createdAt: new Date(timestamp),
			updatedAt: new Date(timestamp),
			taskId,
		};
	};

	const setThreadWaiting = async (
		threadId: string,
		reason: string,
		type: ThreadWaitingType,
	) => {
		await zero.mutate(
			mutators.threads.setWaiting({
				id: threadId,
				waitingReason: reason,
				waitingType: type,
				timestamp: Date.now(),
			}),
		);
	};

	const resumeThread = async (threadId: string) => {
		await zero.mutate(
			mutators.threads.resumeFromWaiting({
				id: threadId,
				timestamp: Date.now(),
			}),
		);
	};

	const approvePlan = async (threadId: string) => {
		await zero.mutate(
			mutators.threads.approvePlan({
				id: threadId,
				timestamp: Date.now(),
			}),
		);
	};

	const rejectPlan = async (threadId: string) => {
		await zero.mutate(
			mutators.threads.rejectPlan({
				id: threadId,
				timestamp: Date.now(),
			}),
		);
	};

	return {
		threads,
		planningThreads,
		activeThreads,
		waitingThreads,
		completedThreads,
		createThread,
		setThreadWaiting,
		resumeThread,
		approvePlan,
		rejectPlan,
		isLoading: false,
	};
}
