/**
 * Topology types - Network visualization
 *
 * Ported from @remy/core topology types for packages/app.
 * Uses camelCase properties following packages/app conventions.
 */

export type NodeType = "hub" | "worker" | "client";
export type NodeStatus = "online" | "offline" | "connecting";
export type ConnectionStatus = "active" | "inactive" | "degraded";

/**
 * Hub-level statistics
 */
export interface HubStats {
	uptime: number; // milliseconds
	totalMessages: number;
	activeThreads: number;
	memoryUsage?: number; // bytes
}

/**
 * Metadata for a topology node
 */
export interface NodeMetadata {
	name?: string;
	platform?: string;
	capabilities?: string[];
	connectedAt?: Date;
	[key: string]: unknown;
}

/**
 * A node in the topology graph (hub, worker, or client)
 */
export interface TopologyNode {
	id: string;
	type: NodeType;
	status: NodeStatus;
	label: string;
	metadata?: NodeMetadata;
	// Optional position for force-directed graphs
	x?: number;
	y?: number;
}

/**
 * A connection between two nodes
 */
export interface TopologyConnection {
	from: string; // source node id
	to: string; // target node id
	status: ConnectionStatus;
	messageCount: number;
	latency?: number; // average latency in ms
	lastActivity?: Date;
}

/**
 * Complete topology data for visualization
 */
export interface TopologyData {
	hub: {
		id: string;
		stats: HubStats;
	};
	nodes: TopologyNode[];
	connections: TopologyConnection[];
	timestamp: Date; // when this snapshot was taken
}
