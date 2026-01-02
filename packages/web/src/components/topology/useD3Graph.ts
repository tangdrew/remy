/**
 * useD3Graph - Hook for managing D3 force-directed graph
 */

import type { TopologyData } from "@remy/core";
import * as d3 from "d3";
import { useEffect, useRef } from "react";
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
	selectedNode?: D3TopologyNode | null;
}

export function useD3Graph(options: UseD3GraphOptions) {
	const { width, height, topology, onNodeClick, selectedNode } = options;
	const svgRef = useRef<SVGSVGElement>(null);

	// Refs to store D3 selections and simulation for updates
	const simulationRef = useRef<d3.Simulation<
		D3TopologyNode,
		D3TopologyConnection
	> | null>(null);
	const gRef = useRef<d3.Selection<
		SVGGElement,
		unknown,
		null,
		undefined
	> | null>(null);

	// 1. Initialize Graph Structure (SVG, Defs, Groups)
	useEffect(() => {
		if (!svgRef.current) return;

		const svg = d3.select(svgRef.current);
		svg.selectAll("*").remove(); // Clear previous render

		// Create arrow markers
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
		gRef.current = g;

		// Add zoom behavior
		const zoom = d3
			.zoom<SVGSVGElement, unknown>()
			.scaleExtent([0.5, 3])
			.on("zoom", (event) => {
				g.attr("transform", event.transform);
			});

		svg.call(zoom);

		// Initialize groups for layering
		g.append("g").attr("class", "links");
		g.append("g").attr("class", "link-labels");
		g.append("g").attr("class", "nodes");
		g.append("g").attr("class", "node-labels");

		// Initialize simulation
		const simulation = d3
			.forceSimulation<D3TopologyNode>()
			.force(
				"link",
				d3
					.forceLink<D3TopologyNode, D3TopologyConnection>()
					.id((d) => d.id)
					.distance(150),
			)
			.force("charge", d3.forceManyBody().strength(-400))
			.force("center", d3.forceCenter(width / 2, height / 2))
			.force("collision", d3.forceCollide().radius(40));

		simulationRef.current = simulation;

		return () => {
			simulation.stop();
		};
	}, [width, height]);

	// 2. Update Data (Nodes, Links)
	useEffect(() => {
		if (!topology || !gRef.current || !simulationRef.current) return;

		const simulation = simulationRef.current;
		const g = gRef.current;

		// Map previous node positions to preserve layout
		const oldNodes = new Map(simulation.nodes().map((n) => [n.id, n]));

		const newNodes: D3TopologyNode[] = [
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
		].map((n) => {
			const old = oldNodes.get(n.id);
			if (old) {
				return {
					...n,
					x: old.x,
					y: old.y,
					vx: old.vx,
					vy: old.vy,
					fx: old.fx,
					fy: old.fy,
				};
			}
			return n;
		});

		const newLinks: D3TopologyConnection[] = topology.connections.map(
			(conn) => ({
				...conn,
				source: conn.from,
				target: conn.to,
			}),
		);

		// Update simulation
		simulation.nodes(newNodes);
		simulation
			.force<d3.ForceLink<D3TopologyNode, D3TopologyConnection>>("link")
			?.links(newLinks);
		simulation.alpha(0.3).restart();

		// JOIN Links
		const link = g
			.select(".links")
			.selectAll<SVGLineElement, D3TopologyConnection>("line")
			.data(newLinks, (d) => `${(d.source as any).id}-${(d.target as any).id}`);

		const linkEnter = link
			.enter()
			.append("line")
			.attr("stroke-width", 2)
			.attr("stroke-opacity", 0.6)
			.attr("marker-end", "url(#arrowhead)");

		const linkMerge = linkEnter.merge(link).attr("stroke", (d) => {
			const severity = getLatencySeverity(d.latency);
			return LATENCY_COLORS[severity];
		});

		link.exit().remove();

		// JOIN Link Labels
		const linkLabel = g
			.select(".link-labels")
			.selectAll<SVGTextElement, D3TopologyConnection>("text")
			.data(newLinks, (d) => `${(d.source as any).id}-${(d.target as any).id}`);

		const linkLabelEnter = linkLabel
			.enter()
			.append("text")
			.attr("font-size", 10)
			.attr("fill", "#666")
			.attr("text-anchor", "middle");

		const linkLabelMerge = linkLabelEnter
			.merge(linkLabel)
			.text((d) => (d.latency ? `${d.latency}ms` : ""));

		linkLabel.exit().remove();

		// JOIN Nodes
		const node = g
			.select(".nodes")
			.selectAll<SVGCircleElement, D3TopologyNode>("circle")
			.data(newNodes, (d) => d.id);

		const nodeEnter = node
			.enter()
			.append("circle")
			.attr("r", (d) => NODE_SIZES[d.type])
			.attr("fill", (d) => NODE_COLORS[d.type])
			.attr("cursor", "pointer")
			.call(
				d3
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
					}),
			)
			.on("click", (_event, d) => {
				onNodeClick?.(d);
			});

		// Apply current selection styles immediately
		const nodeMerge = nodeEnter.merge(node);
		nodeMerge
			.attr("stroke", (d) => (selectedNode?.id === d.id ? "#fbbf24" : "#fff"))
			.attr("stroke-width", (d) => (selectedNode?.id === d.id ? 3 : 2));

		// Update hover handlers to respect closure state
		nodeMerge
			.on("mouseenter", function () {
				d3.select(this).attr("stroke-width", 3).attr("stroke", "#fbbf24");
			})
			.on("mouseleave", function (_event, d) {
				// We need to check selectedNode ref or state here.
				// Since this effect closes over selectedNode, it might be stale if we don't include it in dependencies.
				// However, we are re-running this effect when topology changes.
				// Ideally, we handle styling in a separate effect.
				// But we need to attach listeners.
				// Let's use a class or attribute to mark selection and check that in mouseleave?
				// Or easier: just dispatch an event or check a ref.
				// For now, we will rely on the Styling Effect to update this.
				// But wait, the listeners defined here close over `selectedNode`.
				// If `selectedNode` changes, we don't want to re-run this whole data update effect.
				// So we should NOT include `selectedNode` in dependencies.
				// Instead, we can use a mutable ref for `selectedNode` inside the event handler.
			});

		node.exit().remove();

		// JOIN Labels
		const label = g
			.select(".node-labels")
			.selectAll<SVGTextElement, D3TopologyNode>("text")
			.data(newNodes, (d) => d.id);

		const labelEnter = label
			.enter()
			.append("text")
			.attr("font-size", 12)
			.attr("fill", "#fff")
			.attr("pointer-events", "none");

		const labelMerge = labelEnter
			.merge(label)
			.text((d) => d.label)
			.attr("dx", (d) => NODE_SIZES[d.type] + 5)
			.attr("dy", 4);

		label.exit().remove();

		// Update positions on tick
		simulation.on("tick", () => {
			linkMerge
				.attr("x1", (d) => (d.source as D3TopologyNode).x ?? 0)
				.attr("y1", (d) => (d.source as D3TopologyNode).y ?? 0)
				.attr("x2", (d) => (d.target as D3TopologyNode).x ?? 0)
				.attr("y2", (d) => (d.target as D3TopologyNode).y ?? 0);

			linkLabelMerge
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

			nodeMerge.attr("cx", (d) => d.x ?? 0).attr("cy", (d) => d.y ?? 0);

			labelMerge.attr("x", (d) => d.x ?? 0).attr("y", (d) => d.y ?? 0);
		});
	}, [topology, onNodeClick]); // Intentionally exclude selectedNode

	// 3. Update Styles (Selection)
	useEffect(() => {
		if (!gRef.current) return;

		const g = gRef.current;
		const nodes = g.select(".nodes").selectAll<SVGCircleElement, D3TopologyNode>("circle");

		// Update visual state
		nodes
			.attr("stroke", (d) => (selectedNode?.id === d.id ? "#fbbf24" : "#fff"))
			.attr("stroke-width", (d) => (selectedNode?.id === d.id ? 3 : 2));

		// Update event listeners to access fresh selectedNode
		nodes.on("mouseleave", function (_event, d) {
			const isSelected = selectedNode?.id === d.id;
			d3.select(this)
				.attr("stroke-width", isSelected ? 3 : 2)
				.attr("stroke", isSelected ? "#fbbf24" : "#fff");
		});

	}, [selectedNode]);

	return { svgRef };
}
