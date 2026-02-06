/**
 * API client functions for packages/app
 *
 * These functions call the local TanStack Start API endpoints rather than
 * an external hub server. The app runs the AI agent locally.
 */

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
 * Data needed to trigger an agent run
 */
export interface TriggerRunData {
	assistantMessageId: string;
	userMessageId: string;
	userPartId: string;
	userContent: string;
	timestamp: number;
}

/**
 * Trigger agent execution for a thread
 *
 * Called after creating user + assistant messages via Zero mutations.
 * The agent runs locally and streams responses via the SSE endpoint.
 *
 * Includes user message data so the server can ensure it exists before
 * querying conversation history (handles Zero sync race condition).
 *
 * @param threadId - Thread to run agent on
 * @param data - Message IDs and user content
 */
export async function triggerRun(
	threadId: string,
	data: TriggerRunData,
): Promise<void> {
	// Call the local TanStack Start API endpoint
	const response = await fetch(`/api/threads/${threadId}/run`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify(data),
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
	// Use local API endpoint
	return `/api/messages/${messageId}/stream`;
}

/**
 * Resolve an approval request
 *
 * Calls the approval decision endpoint and returns the thread ID
 * so the caller can track which thread to watch for resumption.
 */
export async function resolveApproval(
	approvalId: string,
	decision: "approved" | "denied",
	rememberScope: "once" | "thread" | "global" = "once",
): Promise<{ threadId: string }> {
	const response = await fetch(`/api/approvals/${approvalId}/decide`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ decision, rememberScope }),
	});
	if (!response.ok) {
		const err = await response.json();
		throw new Error(err.error || "Failed to resolve approval");
	}
	return response.json();
}

/**
 * Fetch topology data
 * TODO: Implement local topology endpoint if needed
 */
export async function fetchTopology(): Promise<
	import("../types/topology").TopologyData
> {
	// Return empty topology for now - this feature may not be needed
	// when running locally without hub
	return {
		hub: {
			id: "app",
			stats: {
				uptime: 0,
				totalMessages: 0,
				activeThreads: 0,
			},
		},
		nodes: [],
		connections: [],
		timestamp: new Date(),
	};
}
