/**
 * useWorkers Hook
 *
 * Reactive hook for querying workers from LiveStore.
 */

import { queryDb } from "@livestore/livestore";
import { useStore } from "@livestore/react";
import { useMemo } from "react";

import { tables } from "../store/schema";

/**
 * Worker type (camelCase for TypeScript)
 */
export interface Worker {
	id: string;
	name: string | null;
	tools: Record<string, unknown> | null;
	status: "online" | "offline" | "busy";
	lastHeartbeat: Date | null;
}

/**
 * Transform database row to Worker type
 */
function rowToWorker(row: typeof tables.workers.Type): Worker {
	return {
		id: row.id,
		name: row.name,
		tools: row.tools ? JSON.parse(row.tools) : null,
		status: row.status as Worker["status"],
		lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
	};
}

/**
 * Hook to query workers
 *
 * @example
 * ```tsx
 * // Get all workers
 * const workers = useWorkers()
 *
 * // Get online workers
 * const onlineWorkers = useWorkers({ status: 'online' })
 *
 * // Get specific worker
 * const worker = useWorkers({ id: 'worker-123' })
 * ```
 */
export function useWorkers(where?: { id?: string; status?: string }): Worker[] {
	const { store } = useStore();

	// Extract filter values for stable dependencies
	const whereId = where?.id;
	const whereStatus = where?.status;

	const queryDef = useMemo(() => {
		const filter =
			whereId || whereStatus ? { id: whereId, status: whereStatus } : undefined;
		const tableQuery = filter ? tables.workers.where(filter) : tables.workers;
		return queryDb(tableQuery, { label: `useWorkers:${whereStatus || "all"}` });
	}, [whereId, whereStatus]);

	const rows = store.useQuery(queryDef);
	return useMemo(() => rows.map(rowToWorker), [rows]);
}
