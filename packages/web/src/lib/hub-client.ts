/**
 * Hub API client functions
 * Provides typed interfaces to the Remy hub server
 */

import type { Message, Thread } from "@remy/core";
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
 * Send a command to the hub
 */
export async function sendCommand(command: {
	type: string;
	payload: Record<string, unknown>;
}): Promise<void> {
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
 * Get the URL for SSE event stream
 */
export function getEventsUrl(): string {
	return `${config.hubUrl}/clients/${config.clientId}/events`;
}
