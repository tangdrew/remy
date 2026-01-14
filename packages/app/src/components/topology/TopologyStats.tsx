/**
 * TopologyStats - Stats overlay for topology visualization
 */

import type { TopologyData } from "../../types/topology";

interface TopologyStatsProps {
	topology: TopologyData;
}

export function TopologyStats({ topology }: TopologyStatsProps) {
	return (
		<div className="absolute bottom-4 left-4 bg-gray-800/90 text-gray-200 border border-gray-700 rounded shadow px-4 py-2 backdrop-blur-sm">
			<div className="flex gap-6 text-sm">
				<div>
					<span className="font-medium">Nodes:</span>{" "}
					{topology.nodes.length + 1}
				</div>
				<div>
					<span className="font-medium">Connections:</span>{" "}
					{topology.connections.length}
				</div>
				<div>
					<span className="font-medium">Active Threads:</span>{" "}
					{topology.hub.stats.activeThreads}
				</div>
				<div>
					<span className="font-medium">Last Updated:</span>{" "}
					{new Date(topology.timestamp).toLocaleTimeString()}
				</div>
			</div>
		</div>
	);
}
