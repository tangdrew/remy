/**
 * Worker data hook - Zero Sync integration
 * Uses Zero queries for real-time worker sync across devices
 */

import { useCallback, useMemo } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type { UpdateWorkerInput, Worker } from "../types/worker";

interface UseWorkersReturn {
	workers: Worker[];
	updateWorker: (workerId: string, updates: UpdateWorkerInput) => Promise<void>;
}

/**
 * Convert Zero row to Worker type
 * Handles snake_case to camelCase conversion
 */
function convertToWorker(row: any): Worker {
	return {
		id: row.id,
		name: row.name ?? null,
		secretHash: row.secret_hash ?? "",
		platform: row.platform ?? null,
		capabilities: Array.isArray(row.capabilities) ? row.capabilities : [],
		tools: Array.isArray(row.tools) ? row.tools : null,
		status: row.status ?? "offline",
		lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
	};
}

export function useWorkers(): UseWorkersReturn {
	const zero = useZero();
	const [rows] = useQuery(queries.workers.all());

	// Convert Zero rows to Workers
	const workers = useMemo(() => {
		return rows.map((row: any): Worker => convertToWorker(row));
	}, [rows]);

	const updateWorker = useCallback(
		async (workerId: string, updates: UpdateWorkerInput) => {
			try {
				const timestamp = Date.now();
				const updateData: {
					id: string;
					name?: string;
					timestamp: number;
				} = {
					id: workerId,
					timestamp,
				};

				if (updates.name !== undefined) updateData.name = updates.name;

				// Use Zero mutator to update worker
				await zero.mutate(mutators.workers.update(updateData));
			} catch (error) {
				console.error("[useWorkers] Failed to update worker:", error);
				throw error;
			}
		},
		[zero],
	);

	return {
		workers,
		updateWorker,
	};
}
