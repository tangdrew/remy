/**
 * useWorkers - Hook for managing workers
 *
 * Provides data fetching and mutation operations for workers.
 */

import type { UpdateWorkerInput, Worker } from "@remy/core";
import { useCallback, useEffect, useState } from "react";
import { fetchWorkers, updateWorker } from "../lib/hub-client";

interface UseWorkersResult {
	workers: Worker[];
	loading: boolean;
	error: string | null;
	refetch: () => Promise<void>;
	updateWorkerById: (
		id: string,
		data: UpdateWorkerInput,
	) => Promise<Worker | null>;
}

/**
 * Hook to fetch and manage workers
 *
 * Returns workers data with loading/error states and refetch capability.
 * Provides updateWorkerById for optimistic updates.
 */
export function useWorkers(): UseWorkersResult {
	const [workers, setWorkers] = useState<Worker[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const loadWorkers = useCallback(async () => {
		try {
			setLoading(true);
			setError(null);
			const data = await fetchWorkers();
			setWorkers(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to fetch workers");
			console.error("Error fetching workers:", err);
		} finally {
			setLoading(false);
		}
	}, []);

	// Load workers on mount
	useEffect(() => {
		loadWorkers();
	}, [loadWorkers]);

	// Update a worker with optimistic update
	const updateWorkerById = useCallback(
		async (id: string, data: UpdateWorkerInput): Promise<Worker | null> => {
			const prevWorkers = workers;
			try {
				// Optimistic update
				setWorkers((current) =>
					current.map((worker) =>
						worker.id === id ? { ...worker, ...data } : worker,
					),
				);

				// Perform actual update
				const updated = await updateWorker(id, data);

				// Update with server response
				setWorkers((current) =>
					current.map((worker) => (worker.id === id ? updated : worker)),
				);

				return updated;
			} catch (err) {
				// Revert optimistic update on error
				setWorkers(prevWorkers);
				setError(
					err instanceof Error ? err.message : "Failed to update worker",
				);
				console.error("Error updating worker:", err);
				return null;
			}
		},
		[workers],
	);

	return {
		workers,
		loading,
		error,
		refetch: loadWorkers,
		updateWorkerById,
	};
}
