/**
 * Hub API client functions
 * Provides typed interfaces to the Remy hub server
 *
 * Uses shared types from @remy/core to ensure hub/client compatibility.
 * All command types match exactly what the hub expects.
 */

import type { ClientCommand, Message, Thread } from "@remy/core";
import { getHubConfig } from "./config";

const config = getHubConfig();

/**
 * Fetch all threads for the current client
 */
export async function fetchThreads(): Promise<Thread[]> {
	const response = await fetch(
		`${config.hubUrl}/clients/${config.clientId}/threads`,
		{
			method: "GET",
			headers: {
				"Content-Type": "application/json",
			},
		},
	);

	if (!response.ok) {
		throw new Error(`Failed to fetch threads: ${response.statusText}`);
	}

	const json = await response.json();

	// Handle various response formats: [...], { data: [...] }, { threads: [...] }
	const data = (
		Array.isArray(json) ? json : (json.threads ?? json.data ?? [])
	) as Array<{
		id: string;
		title: string | null;
		status: string;
		sourceType: string;
		sourceId: string | null;
		createdAt: string;
		updatedAt: string;
	}>;

	// Convert date strings to Date objects
	return data.map((thread: (typeof data)[0]) => ({
		...thread,
		createdAt: new Date(thread.createdAt),
		updatedAt: new Date(thread.updatedAt),
	})) as Thread[];
}

/**
 * Fetch all messages for a specific thread
 */
export async function fetchMessages(threadId: string): Promise<Message[]> {
	const response = await fetch(
		`${config.hubUrl}/threads/${threadId}/messages`,
		{
			method: "GET",
			headers: {
				"Content-Type": "application/json",
			},
		},
	);

	if (!response.ok) {
		throw new Error(`Failed to fetch messages: ${response.statusText}`);
	}

	const json = await response.json();

	// Handle various response formats: [...], { data: [...] }, { messages: [...] }
	const data = (
		Array.isArray(json) ? json : (json.messages ?? json.data ?? [])
	) as Array<{
		id: string;
		threadId: string;
		role: string;
		content: string;
		createdAt: string;
	}>;

	// Convert date strings to Date objects
	return data.map((message: (typeof data)[0]) => ({
		...message,
		createdAt: new Date(message.createdAt),
	})) as Message[];
}

/**
 * Send a typed command to the hub
 *
 * Uses ClientCommand from @remy/core which defines all valid command types.
 * TypeScript will enforce the correct shape for each command type.
 */
export async function sendCommand(command: ClientCommand): Promise<void> {
	const response = await fetch(
		`${config.hubUrl}/clients/${config.clientId}/commands`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(command),
		},
	);

	if (!response.ok) {
		throw new Error(`Failed to send command: ${response.statusText}`);
	}
}

/**
 * Send a message to a thread
 *
 * If threadId is omitted, a new thread will be created automatically.
 * If content is empty/omitted, only the thread is created (no message).
 */
export async function sendMessage(
	content: string,
	threadId?: string,
): Promise<void> {
	return sendCommand({
		type: "message.send",
		content,
		...(threadId && { threadId }),
	});
}

/**
 * Create a new empty thread
 *
 * Creates a thread without sending an initial message.
 * The user can start a conversation in the new thread.
 */
export async function createThread(): Promise<void> {
	return sendCommand({
		type: "message.send",
		content: "", // Empty content = create thread only
	});
}

/**
 * Subscribe to real-time updates for a thread
 */
export async function subscribeToThread(threadId: string): Promise<void> {
	return sendCommand({
		type: "thread.subscribe",
		threadId,
	});
}

/**
 * Unsubscribe from real-time updates for a thread
 */
export async function unsubscribeFromThread(threadId: string): Promise<void> {
	return sendCommand({
		type: "thread.unsubscribe",
		threadId,
	});
}

/**
 * Cancel a running thread (stops AI processing)
 */
export async function cancelThread(threadId: string): Promise<void> {
	return sendCommand({
		type: "thread.cancel",
		threadId,
	});
}

/**
 * Rename a thread
 */
export async function renameThread(
	threadId: string,
	title: string,
): Promise<void> {
	return sendCommand({
		type: "thread.rename",
		threadId,
		title,
	});
}

/**
 * Delete a thread
 */
export async function deleteThread(threadId: string): Promise<void> {
	return sendCommand({
		type: "thread.delete",
		threadId,
	});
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
 * Get the URL for SSE event stream
 */
export function getEventsUrl(): string {
	return `${config.hubUrl}/clients/${config.clientId}/events`;
}

/**
 * Get the current client ID
 */
export function getClientId(): string {
	return config.clientId;
}

/**
 * Get the URL for Durable Streams state sync
 * 
 * The Durable Streams server runs on a separate port (default 4437).
 * The stream name is "state:default" which contains all state events.
 */
export function getStreamUrl(): string {
	// Use VITE_STREAM_URL if set, otherwise derive from hub URL
	if (import.meta.env.VITE_STREAM_URL) {
		return import.meta.env.VITE_STREAM_URL;
	}
	
	// Default: stream server on port 4437 with state:default stream
	return "http://localhost:4437/v1/stream/state:default";
}
