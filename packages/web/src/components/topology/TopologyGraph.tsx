/**
 * TopologyGraph - D3 force-directed network topology visualization
 */

import type { TopologyData } from "@remy/core";
import { useState } from "react";
import { NodeDetailPanel } from "./NodeDetailPanel";
import { TopologyLegend } from "./TopologyLegend";
import type { D3TopologyNode } from "./types";
import { useD3Graph } from "./useD3Graph";

interface TopologyGraphProps {
	topology: TopologyData | null;
	width?: number;
	height?: number;
}

export function TopologyGraph({
	topology,
	width = 1200,
	height = 800,
}: TopologyGraphProps) {
	const [showLegend, setShowLegend] = useState(true);
	const [selectedNode, setSelectedNode] = useState<D3TopologyNode | null>(null);

	const { svgRef } = useD3Graph({
		width,
		height,
		topology,
		onNodeClick: setSelectedNode,
		selectedNode,
	});

	if (!topology) {
		return (
			<div className="flex items-center justify-center h-full">
				<div className="text-gray-500">No topology data available</div>
			</div>
		);
	}

	return (
		<div className="relative w-full h-full bg-gray-900">
			{/* Main Graph */}
			<svg
				ref={svgRef}
				width={width}
				height={height}
				className="w-full h-full"
			/>

			{/* Legend Toggle */}
			<div className="absolute top-4 right-4 flex gap-2">
				<button
					type="button"
					onClick={() => setShowLegend(!showLegend)}
					className="px-3 py-2 bg-gray-800 text-gray-200 border border-gray-700 rounded shadow hover:bg-gray-700 text-sm transition-colors"
				>
					{showLegend ? "Hide" : "Show"} Legend
				</button>
			</div>

			{/* Legend Panel */}
			{showLegend && (
				<div className="absolute top-16 right-4">
					<TopologyLegend />
				</div>
			)}

			{/* Node Detail Panel */}
			{selectedNode && (
				<div className="absolute top-4 left-4">
					<NodeDetailPanel
						node={selectedNode}
						onClose={() => setSelectedNode(null)}
					/>
				</div>
			)}

			{/* Stats Overlay */}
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
		</div>
	);
}
