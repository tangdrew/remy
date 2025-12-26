/**
 * useThreads Hook
 *
 * Re-exports from the new store implementation with camelCase transformation
 * for backward compatibility.
 */

import type { ThreadState } from "@remy/core/state/schema";
import { useThreads as useThreadsRaw, useThread as useThreadRaw } from "../store";

/**
 * Thread type (camelCase for TypeScript)
 */
export interface Thread {
	id: string;
	title: string | null;
	status: "active" | "completed" | "error";
	sourceType: "client" | "worker" | "schedule";
	sourceId: string | null;
	createdAt: Date;
	updatedAt: Date;
}

/**
 * Transform database row to Thread type
 */
function threadStateToThread(row: ThreadState): Thread {
	return {
		id: row.id,
		title: row.title,
		status: row.status as Thread["status"],
		sourceType: row.source_type as Thread["sourceType"],
		sourceId: row.source_id,
		createdAt: new Date(row.created_at),
		updatedAt: new Date(row.updated_at),
	};
}

/**
 * Get all threads, sorted by updated_at descending
 */
export function useThreads(): Thread[] {
	const threads = useThreadsRaw();
	return threads.map(threadStateToThread);
}

/**
 * Get a single thread by ID
 */
export function useThread(threadId: string): Thread | null {
	const thread = useThreadRaw(threadId);
	return thread ? threadStateToThread(thread) : null;
}
