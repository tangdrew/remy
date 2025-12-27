/**
 * useD3Graph - Hook for managing D3 force-directed graph
 */

import type { TopologyData } from "@remy/core";
import * as d3 from "d3";
import { useEffect, useRef, useState } from "react";
import type { D3TopologyConnection, D3TopologyNode } from "./types";
import {
	getLatencySeverity,
	LATENCY_COLORS,
	NODE_COLORS,
	NODE_SIZES,
} from "./types";

interface UseD3GraphOptions {
	width: number;
	height: number;
	topology: TopologyData | null;
	onNodeClick?: (node: D3TopologyNode) => void;
}

export function useD3Graph(options: UseD3GraphOptions) {
	const { width, height, topology, onNodeClick } = options;
	const svgRef = useRef<SVGSVGElement>(null);
	const [selectedNode, setSelectedNode] = useState<D3TopologyNode | null>(null);

	useEffect(() => {
		if (!svgRef.current || !topology) return;

		const svg = d3.select(svgRef.current);
		svg.selectAll("*").remove(); // Clear previous render

		// Convert topology data to D3 format
		const nodes: D3TopologyNode[] = [
			// Hub node
			{
				id: topology.hub.id,
				type: "hub" as const,
				status: "online" as const,
				label: "Hub",
				metadata: {
					...topology.hub.stats,
				},
			},
			// Other nodes
			...topology.nodes,
		];

		const links: D3TopologyConnection[] = topology.connections.map((conn) => ({
			...conn,
			source: conn.from,
			target: conn.to,
		}));

		// Create force simulation
		const simulation = d3
			.forceSimulation<D3TopologyNode>(nodes)
			.force(
				"link",
				d3
					.forceLink<D3TopologyNode, D3TopologyConnection>(links)
					.id((d) => d.id)
					.distance(150),
			)
			.force("charge", d3.forceManyBody().strength(-400))
			.force("center", d3.forceCenter(width / 2, height / 2))
			.force("collision", d3.forceCollide().radius(40));

		// Create arrow markers for directed edges
		const defs = svg.append("defs");
		defs
			.append("marker")
			.attr("id", "arrowhead")
			.attr("viewBox", "0 -5 10 10")
			.attr("refX", 25)
			.attr("refY", 0)
			.attr("orient", "auto")
			.attr("markerWidth", 6)
			.attr("markerHeight", 6)
			.append("path")
			.attr("d", "M0,-5L10,0L0,5")
			.attr("fill", "#999");

		// Create container group for zoom/pan
		const g = svg.append("g");

		// Add zoom behavior
		const zoom = d3
			.zoom<SVGSVGElement, unknown>()
			.scaleExtent([0.5, 3])
			.on("zoom", (event) => {
				g.attr("transform", event.transform);
			});

		svg.call(zoom);

		// Create links
		const link = g
			.append("g")
			.selectAll<SVGLineElement, D3TopologyConnection>("line")
			.data(links)
			.join("line")
			.attr("stroke", (d) => {
				const severity = getLatencySeverity(d.latency);
				return LATENCY_COLORS[severity];
			})
			.attr("stroke-width", 2)
			.attr("stroke-opacity", 0.6)
			.attr("marker-end", "url(#arrowhead)");

		// Create link labels for latency
		const linkLabel = g
			.append("g")
			.selectAll<SVGTextElement, D3TopologyConnection>("text")
			.data(links)
			.join("text")
			.attr("font-size", 10)
			.attr("fill", "#666")
			.attr("text-anchor", "middle")
			.text((d) => (d.latency ? `${d.latency}ms` : ""));

		// Create nodes
		const node = g
			.append("g")
			.selectAll<SVGCircleElement, D3TopologyNode>("circle")
			.data(nodes)
			.join("circle")
			.attr("r", (d) => NODE_SIZES[d.type])
			.attr("fill", (d) => NODE_COLORS[d.type])
			.attr("stroke", "#fff")
			.attr("stroke-width", 2)
			.attr("cursor", "pointer")
			.on("click", (_event, d) => {
				setSelectedNode(d);
				onNodeClick?.(d);
			});

		// Add hover effect
		node
			.on("mouseenter", function () {
				d3.select(this).attr("stroke-width", 3).attr("stroke", "#fbbf24");
			})
			.on("mouseleave", function (_event, d) {
				const isSelected = selectedNode?.id === d.id;
				d3.select(this)
					.attr("stroke-width", isSelected ? 3 : 2)
					.attr("stroke", isSelected ? "#fbbf24" : "#fff");
			});

		// Create node labels
		const label = g
			.append("g")
			.selectAll<SVGTextElement, D3TopologyNode>("text")
			.data(nodes)
			.join("text")
			.text((d) => d.label)
			.attr("font-size", 12)
			.attr("dx", (d) => NODE_SIZES[d.type] + 5)
			.attr("dy", 4)
			.attr("fill", "#fff")
			.attr("pointer-events", "none");

		// Add drag behavior
		const drag = d3
			.drag<SVGCircleElement, D3TopologyNode>()
			.on("start", (event) => {
				if (!event.active) simulation.alphaTarget(0.3).restart();
				event.subject.fx = event.subject.x;
				event.subject.fy = event.subject.y;
			})
			.on("drag", (event) => {
				event.subject.fx = event.x;
				event.subject.fy = event.y;
			})
			.on("end", (event) => {
				if (!event.active) simulation.alphaTarget(0);
				event.subject.fx = null;
				event.subject.fy = null;
			});

		node.call(drag);

		// Update positions on tick
		simulation.on("tick", () => {
			link
				.attr("x1", (d) => (d.source as D3TopologyNode).x ?? 0)
				.attr("y1", (d) => (d.source as D3TopologyNode).y ?? 0)
				.attr("x2", (d) => (d.target as D3TopologyNode).x ?? 0)
				.attr("y2", (d) => (d.target as D3TopologyNode).y ?? 0);

			linkLabel
				.attr(
					"x",
					(d) =>
						((d.source as D3TopologyNode).x ?? 0) / 2 +
						((d.target as D3TopologyNode).x ?? 0) / 2,
				)
				.attr(
					"y",
					(d) =>
						((d.source as D3TopologyNode).y ?? 0) / 2 +
						((d.target as D3TopologyNode).y ?? 0) / 2,
				);

			node.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);

			label.attr("x", (d) => d.x ?? 0).attr("y", (d) => d.y ?? 0);
		});

		// Cleanup on unmount
		return () => {
			simulation.stop();
		};
	}, [topology, width, height, onNodeClick, selectedNode]);

	return { svgRef, selectedNode, setSelectedNode };
}
