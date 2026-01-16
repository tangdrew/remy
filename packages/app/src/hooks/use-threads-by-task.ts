/**
 * Hook to get all threads for a specific task
 * Returns threads grouped by status for easy display
 */

import { useMemo } from "react";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { generateId } from "@/lib/hub-client";
import type { Thread, ThreadStatus, ThreadWaitingType } from "@/types/thread";

interface UseThreadsByTaskResult {
	threads: Thread[];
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
			waitingSince: row.waiting_since
				? new Date(row.waiting_since)
				: undefined,
			waitingType: row.waiting_type as ThreadWaitingType | undefined,
		}));
	}, [threadRows]);

	// Group threads by status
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

	return {
		threads,
		activeThreads,
		waitingThreads,
		completedThreads,
		createThread,
		setThreadWaiting,
		resumeThread,
		isLoading: false,
	};
}
