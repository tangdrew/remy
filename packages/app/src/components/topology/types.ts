/**
 * D3 Force Simulation Types
 */

import type { SimulationNodeDatum } from "d3";
import type {
	TopologyNode as BaseTopologyNode,
	TopologyConnection,
} from "../../types/topology";

/**
 * Extended topology node with D3 force simulation properties
 */
export interface D3TopologyNode extends BaseTopologyNode, SimulationNodeDatum {
	// D3 adds x, y, vx, vy, fx, fy automatically
}

/**
 * Extended connection with source/target references for D3
 */
export interface D3TopologyConnection extends TopologyConnection {
	source: string | D3TopologyNode;
	target: string | D3TopologyNode;
}

/**
 * Latency severity for visual indicators
 */
export type LatencySeverity = "good" | "warning" | "critical";

/**
 * Get latency severity based on milliseconds
 */
export function getLatencySeverity(latency?: number): LatencySeverity {
	if (!latency) return "good";
	if (latency < 100) return "good";
	if (latency < 500) return "warning";
	return "critical";
}

/**
 * Color mapping for node types
 */
export const NODE_COLORS = {
	hub: "#3b82f6", // blue
	worker: "#22c55e", // green
	client: "#a855f7", // purple
} as const;

/**
 * Color mapping for node status
 */
export const STATUS_COLORS = {
	online: "#22c55e", // green
	offline: "#ef4444", // red
	connecting: "#eab308", // yellow
} as const;

/**
 * Color mapping for latency severity
 */
export const LATENCY_COLORS = {
	good: "#22c55e", // green
	warning: "#eab308", // yellow
	critical: "#ef4444", // red
} as const;

/**
 * Node size mapping
 */
export const NODE_SIZES = {
	hub: 24,
	worker: 16,
	client: 16,
} as const;
