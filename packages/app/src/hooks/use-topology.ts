/**
 * useTopology - Hook for fetching network topology data
 *
 * Provides topology visualization data for the hub, workers, and clients.
 * Uses REST polling (not Zero) as topology is hub-specific.
 */

import { useCallback, useEffect, useState } from "react";
import { fetchTopology } from "../lib/hub-client";
import type { TopologyData } from "../types/topology";

interface UseTopologyResult {
	topology: TopologyData | null;
	loading: boolean;
	error: string | null;
	refetch: () => Promise<void>;
}

interface UseTopologyOptions {
	/** Auto-refresh interval in milliseconds (default: disabled) */
	refreshInterval?: number;
}

/**
 * Hook to fetch topology data
 *
 * Returns topology data with loading/error states and refetch capability.
 * Optionally supports auto-refresh for real-time visualization.
 *
 * @param options - Configuration options including refresh interval
 */
export function useTopology(
	options: UseTopologyOptions = {},
): UseTopologyResult {
	const { refreshInterval } = options;
	const [topology, setTopology] = useState<TopologyData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const loadTopology = useCallback(async () => {
		try {
			setLoading(true);
			setError(null);
			const data = await fetchTopology();
			setTopology(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to fetch topology");
			console.error("Error fetching topology:", err);
		} finally {
			setLoading(false);
		}
	}, []);

	// Load topology on mount
	useEffect(() => {
		loadTopology();
	}, [loadTopology]);

	// Auto-refresh if interval is set
	useEffect(() => {
		if (!refreshInterval) return;

		const intervalId = setInterval(() => {
			loadTopology();
		}, refreshInterval);

		return () => clearInterval(intervalId);
	}, [refreshInterval, loadTopology]);

	return {
		topology,
		loading,
		error,
		refetch: loadTopology,
	};
}
