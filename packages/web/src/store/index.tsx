"use client";

/**
 * Durable Streams Store Provider for Remy Web Client
 *
 * Provides reactive state management via Durable Streams + TanStack DB.
 * Uses OPFS for browser storage (via the underlying DurableStream client).
 *
 * NOTE: The "use client" directive ensures this module is only evaluated
 * in the browser, which is required for OPFS and streaming APIs.
 */

import { DurableStream } from "@durable-streams/client";
import { createStreamDB } from "@durable-streams/state";
import { stateSchema } from "@remy/core/state/schema";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import {
	createContext,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from "react";

// ============================================================================
// StreamDB Instance
// ============================================================================

export type AppDB = Awaited<ReturnType<typeof createAppDB>>;

async function createAppDB(streamUrl: string) {
	// Ensure stream exists before connecting
	try {
		const stream = new DurableStream({
			url: streamUrl,
			contentType: "application/json",
		});
		const head = await stream.head();
		if (!head) {
			await DurableStream.create({
				url: streamUrl,
				contentType: "application/json",
			});
		}
	} catch {
		await DurableStream.create({
			url: streamUrl,
			contentType: "application/json",
		});
	}

	const db = createStreamDB({
		streamOptions: {
			url: streamUrl,
			contentType: "application/json",
		},
		state: stateSchema,
	});

	// Preload initial data
	await db.preload();

	return db;
}

// ============================================================================
// React Context
// ============================================================================

const DBContext = createContext<AppDB | null>(null);

export function useDB() {
	const db = useContext(DBContext);
	if (!db) throw new Error("useDB must be used within StoreProvider");
	return db;
}

export function StoreProvider({
	children,
	streamUrl = "http://localhost:4437/v1/stream/state:default",
}: {
	children: ReactNode;
	streamUrl?: string;
}) {
	const [db, setDB] = useState<AppDB | null>(null);
	const [error, setError] = useState<Error | null>(null);

	useEffect(() => {
		let cancelled = false;
		let dbInstance: AppDB | null = null;

		createAppDB(streamUrl)
			.then((newDb) => {
				if (!cancelled) {
					dbInstance = newDb;
					setDB(newDb);
				} else {
					// If cancelled before we could set state, close the db
					newDb.close();
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setError(err);
				}
			});

		return () => {
			cancelled = true;
			if (dbInstance) {
				dbInstance.close();
			}
		};
	}, [streamUrl]);

	if (error) {
		return (
			<div className="flex h-screen items-center justify-center bg-background text-foreground">
				<div className="text-center text-destructive">
					<div className="text-lg font-medium">Connection Error</div>
					<div className="text-sm">{error.message}</div>
				</div>
			</div>
		);
	}

	if (!db) {
		return (
			<div className="flex h-screen items-center justify-center bg-background text-foreground">
				<div className="text-center">
					<div className="text-lg font-medium">Connecting to stream...</div>
				</div>
			</div>
		);
	}

	return <DBContext.Provider value={db}>{children}</DBContext.Provider>;
}

// ============================================================================
// Reactive Query Hooks (using TanStack DB's useLiveQuery)
// ============================================================================

/**
 * Get all threads, sorted by updated_at descending
 */
export function useThreads() {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.threads);
	// Sort in memory since TanStack DB doesn't yet support orderBy on collections
	return (data ?? []).sort((a, b) => {
		return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
	});
}

/**
 * Get a single thread by ID
 */
export function useThread(threadId: string) {
	const db = useDB();
	const { data } = useLiveQuery(
		(q) =>
			q
				.from({ threads: db.collections.threads })
				.where(({ threads }) => eq(threads.id, threadId))
				.findOne(),
	);
	return data ?? null;
}

/**
 * Get messages for a thread, sorted by created_at ascending
 */
export function useMessages(threadId: string) {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.messages);
	// Filter and sort in memory
	return (data ?? [])
		.filter((msg) => msg.thread_id === threadId)
		.sort(
			(a, b) =>
				new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
		);
}

/**
 * Get pending approvals
 */
export function usePendingApprovals() {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.approvals);
	return (data ?? []).filter((approval) => approval.status === "pending");
}

/**
 * Get online workers
 */
export function useOnlineWorkers() {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.workers);
	return (data ?? []).filter((worker) => worker.status === "online");
}

/**
 * Get all workers
 */
export function useWorkers() {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.workers);
	return data ?? [];
}

/**
 * Get tool calls for a thread
 */
export function useToolCalls(threadId: string) {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.toolCalls);
	// Filter and sort in memory
	return (data ?? [])
		.filter((call) => call.thread_id === threadId)
		.sort(
			(a, b) =>
				new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
		);
}

/**
 * Get all schedules
 */
export function useSchedules() {
	const db = useDB();
	const { data } = useLiveQuery(() => db.collections.schedules);
	return data ?? [];
}

// Re-export types from state schema for convenience
export type {
	ThreadState,
	MessageState,
	ToolCallState,
	ApprovalState,
	WorkerState,
	ScheduleState,
} from "@remy/core/state/schema";
