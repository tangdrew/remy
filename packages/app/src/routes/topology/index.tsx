/**
 * Topology Route - Network topology visualization page
 *
 * Following packages/app patterns:
 * - Uses ssr: false (topology data is REST-based, not Zero)
 * - Polls every 5 seconds for real-time updates
 */

import { createFileRoute } from "@tanstack/react-router";
import { TopologyGraph } from "@/components/topology/TopologyGraph";
import { useTopology } from "../../hooks/use-topology";

export const Route = createFileRoute("/topology/")({
	component: TopologyPage,
	// Topology uses REST polling, not Zero sync
	ssr: false,
});

function TopologyPage() {
	// Auto-refresh every 5 seconds for real-time updates
	const { topology, loading, error, refetch } = useTopology({
		refreshInterval: 5000,
	});

	if (loading && !topology) {
		return (
			<div className="flex items-center justify-center h-screen">
				<div className="text-gray-500">Loading topology...</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="flex flex-col items-center justify-center h-screen gap-4">
				<div className="text-red-500">Error loading topology: {error}</div>
				<button
					type="button"
					onClick={() => refetch()}
					className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
				>
					Retry
				</button>
			</div>
		);
	}

	return (
		<div className="h-full w-full overflow-hidden">
			<TopologyGraph topology={topology} />
		</div>
	);
}
