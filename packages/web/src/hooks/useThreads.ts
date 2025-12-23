/**
 * useThreads Hook
 *
 * Reactive hook for querying threads from LiveStore.
 */

import { queryDb } from "@livestore/livestore";
import { useQuery } from "@livestore/react";
import { useMemo } from "react";
import { tables } from "../store/schema";

/**
 * Database row type (snake_case from SQLite)
 */
interface ThreadRow {
	readonly id: string;
	readonly title: string | null;
	readonly status: string;
	readonly source_type: string;
	readonly source_id: string | null;
	readonly created_at: string;
	readonly updated_at: string;
}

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
function rowToThread(row: ThreadRow): Thread {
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
 * Hook to query threads
 *
 * @example
 * ```tsx
 * // Get all threads
 * const threads = useThreads()
 *
 * // Get active threads
 * const activeThreads = useThreads({ status: 'active' })
 *
 * // Get specific thread
 * const thread = useThreads({ id: 'thread-123' })
 * ```
 */
export function useThreads(where?: { id?: string; status?: string }): Thread[] {
	// Extract filter values for stable dependencies
	const whereId = where?.id;
	const whereStatus = where?.status;

	// Create a memoized query definition to avoid recreating it on every render
	const queryDef = useMemo(() => {
		const filter =
			whereId || whereStatus ? { id: whereId, status: whereStatus } : undefined;
		const tableQuery = filter
			? tables.threads.where(filter).orderBy("updated_at", "desc")
			: tables.threads.orderBy("updated_at", "desc");
		return queryDb(tableQuery, { label: `useThreads:${whereStatus || "all"}` });
	}, [whereId, whereStatus]);

	const rows = useQuery(queryDef) as ThreadRow[];
	return useMemo(() => rows.map(rowToThread), [rows]);
}
