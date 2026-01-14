/**
 * Hub API client functions for packages/app
 * Provides typed interfaces to the Remy hub server for AI integration
 */

import { getHubConfig } from "./config";

const config = getHubConfig();

/**
 * Generate a unique ID with the given prefix
 * Uses crypto.randomUUID for browser compatibility
 * @param prefix - The prefix to use (e.g., 'msg', 'part')
 * @returns A unique ID string like 'msg_abc123...'
 */
export function generateId(prefix: string): string {
	return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 21)}`;
}

/**
 * Trigger agent execution for a thread
 *
 * Called after creating user + assistant messages via Zero mutations.
 * The agent will stream responses via the SSE endpoint.
 *
 * @param threadId - Thread to run agent on
 * @param assistantMessageId - Pre-created assistant message placeholder
 * @param clientId - Client ID for tracking (optional, defaults to configured client)
 */
export async function triggerRun(
	threadId: string,
	assistantMessageId: string,
	clientId?: string,
): Promise<void> {
	const response = await fetch(`${config.hubUrl}/threads/${threadId}/run`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			assistantMessageId,
			clientId: clientId ?? config.clientId,
		}),
	});

	if (!response.ok) {
		const text = await response.text();
		throw new Error(`Failed to trigger run: ${response.statusText} - ${text}`);
	}
}

/**
 * Get the URL for message stream SSE endpoint
 */
export function getMessageStreamUrl(messageId: string): string {
	return `${config.hubUrl}/messages/${messageId}/stream`;
}

/**
 * Get the current client ID
 */
export function getClientId(): string {
	return config.clientId;
}

/**
 * Command sent to hub
 */
interface HubCommand {
	type: string;
	[key: string]: unknown;
}

/**
 * Send a command to the hub
 */
async function sendCommand(command: HubCommand): Promise<void> {
	const response = await fetch(`${config.hubUrl}/command`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify(command),
	});

	if (!response.ok) {
		const text = await response.text();
		throw new Error(`Command failed: ${response.statusText} - ${text}`);
	}
}

/**
 * Resolve an approval request
 */
export async function resolveApproval(
	approvalId: string,
	decision: "approved" | "denied",
): Promise<void> {
	return sendCommand({
		type: "approval.resolve",
		approvalId,
		decision,
	});
}

/**
 * Fetch topology data
 */
export async function fetchTopology(): Promise<
	import("../types/topology").TopologyData
> {
	const response = await fetch(`${config.hubUrl}/topology`, {
		method: "GET",
		headers: {
			"Content-Type": "application/json",
		},
	});

	if (!response.ok) {
		throw new Error(`Failed to fetch topology: ${response.statusText}`);
	}

	const json = await response.json();

	// Server returns:
	// {
	//   hub: { uptime, startedAt, version },
	//   connections: { workers: { list: [] }, clients: { list: [] } },
	//   metrics: { totalMessages, ... }
	// }
	//
	// We need to convert to TopologyData structure:
	// {
	//   hub: { id: "hub", stats: { ... } },
	//   nodes: [...],
	//   connections: [...]
	// }

	const raw = json.topology ?? json.data ?? json;

	// Helper types for raw server response
	type EntityList = Array<{
		id: string;
		connectedAt: string;
		messageCount: number;
		lastMessageAt: string | null;
	}>;

	const workers = (raw.connections?.workers?.list || []) as EntityList;
	const clients = (raw.connections?.clients?.list || []) as EntityList;

	// Transform to nodes
	const nodes = [
		...workers.map((w) => ({
			id: w.id,
			type: "worker" as const,
			status: "online" as const,
			label: `Worker ${w.id.substring(0, 8)}`,
			metadata: {
				connectedAt: new Date(w.connectedAt),
			},
		})),
		...clients.map((c) => ({
			id: c.id,
			type: "client" as const,
			status: "online" as const,
			label: `Client ${c.id.substring(0, 8)}`,
			metadata: {
				connectedAt: new Date(c.connectedAt),
			},
		})),
	];

	// Transform to connections
	const connections = [
		...workers.map((w) => ({
			from: "hub",
			to: w.id,
			status: "active" as const,
			messageCount: w.messageCount,
			lastActivity: w.lastMessageAt ? new Date(w.lastMessageAt) : undefined,
		})),
		...clients.map((c) => ({
			from: "hub",
			to: c.id,
			status: "active" as const,
			messageCount: c.messageCount,
			lastActivity: c.lastMessageAt ? new Date(c.lastMessageAt) : undefined,
		})),
	];

	return {
		hub: {
			id: "hub",
			stats: {
				uptime: raw.hub?.uptime || 0,
				totalMessages: raw.metrics?.totalMessages || 0,
				activeThreads: 0, // Not currently exposed by API
			},
		},
		nodes,
		connections,
		timestamp: new Date(),
	};
}
