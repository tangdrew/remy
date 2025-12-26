/**
 * useWorkers Hook
 *
 * Re-exports from the new store implementation with camelCase transformation
 * for backward compatibility.
 */

import type { WorkerState } from "@remy/core/state/schema";
import {
	useWorkers as useWorkersRaw,
	useOnlineWorkers as useOnlineWorkersRaw,
} from "../store";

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
function workerStateToWorker(row: WorkerState): Worker {
	return {
		id: row.id,
		name: row.name,
		tools: row.tools ? JSON.parse(row.tools) : null,
		status: row.status as Worker["status"],
		lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
	};
}

/**
 * Hook to query all workers
 */
export function useWorkers(): Worker[] {
	const workers = useWorkersRaw();
	return workers.map(workerStateToWorker);
}

/**
 * Hook to query online workers
 */
export function useOnlineWorkers(): Worker[] {
	const workers = useOnlineWorkersRaw();
	return workers.map(workerStateToWorker);
}
