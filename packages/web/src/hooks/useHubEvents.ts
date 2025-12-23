/**
 * useHubEvents Hook
 *
 * Subscribes to Server-Sent Events (SSE) from the hub and commits
 * events to LiveStore for reactive queries.
 */

import { useStore } from "@livestore/react";
import { useEffect, useRef } from "react";
import { events } from "../store/schema";

/**
 * Hub event types that can be received via SSE
 */
interface ThreadCreatedEvent {
	type: "thread.created";
	thread: {
		id: string;
		title?: string;
		status: string;
		sourceType: string;
		sourceId?: string;
		createdAt: string;
		updatedAt: string;
	};
}

interface ThreadUpdatedEvent {
	type: "thread.updated";
	thread: {
		id: string;
		title?: string;
		status?: string;
		updatedAt: string;
	};
}

interface ThreadCompletedEvent {
	type: "thread.completed";
	threadId: string;
}

interface MessageEvent {
	type: "message";
	message: {
		id: string;
		threadId: string;
		role: string;
		content: string;
		createdAt: string;
	};
}

interface WorkerStatusEvent {
	type: "worker.status";
	workers: Array<{
		id: string;
		name?: string;
		tools?: Record<string, unknown>;
		status: string;
		lastHeartbeat?: string;
	}>;
}

interface ToolProgressEvent {
	type: "tool.progress";
	callId: string;
	progress: number;
	message?: string;
}

type HubEvent =
	| ThreadCreatedEvent
	| ThreadUpdatedEvent
	| ThreadCompletedEvent
	| MessageEvent
	| WorkerStatusEvent
	| ToolProgressEvent;

/**
 * Hook to subscribe to hub events via SSE
 *
 * @param hubUrl - Base URL of the hub (e.g., 'http://localhost:3100')
 * @param clientId - Client ID for authentication
 * @param enabled - Whether to connect (default: true)
 *
 * @example
 * ```tsx
 * function App() {
 *   useHubEvents('http://localhost:3100', 'client-123')
 *   // Now all components can use reactive queries
 *   return <ThreadList />
 * }
 * ```
 */
export function useHubEvents(hubUrl: string, clientId: string, enabled = true) {
	const { store } = useStore();
	const eventSourceRef = useRef<EventSource | null>(null);

	useEffect(() => {
		if (!enabled) {
			return;
		}

		// Construct SSE endpoint
		const url = `${hubUrl}/api/events?clientId=${encodeURIComponent(clientId)}`;

		console.log("[useHubEvents] Connecting to SSE:", url);

		const eventSource = new EventSource(url);
		eventSourceRef.current = eventSource;

		eventSource.onopen = () => {
			console.log("[useHubEvents] SSE connection opened");
		};

		eventSource.onerror = (error) => {
			console.error("[useHubEvents] SSE error:", error);
			// EventSource will automatically reconnect
		};

		// Generic message handler
		eventSource.onmessage = (event) => {
			try {
				const data = JSON.parse(event.data) as HubEvent;
				handleEvent(data);
			} catch (error) {
				console.error("[useHubEvents] Failed to parse event:", error);
			}
		};

		// Listen for specific event types
		const eventTypes = [
			"thread.created",
			"thread.updated",
			"thread.completed",
			"message",
			"worker.status",
			"tool.progress",
		];

		for (const eventType of eventTypes) {
			eventSource.addEventListener(eventType, (event) => {
				try {
					// EventSource messages are MessageEvent with a 'data' property
					const messageEvent = event as { data: string };
					const data = JSON.parse(messageEvent.data) as HubEvent;
					handleEvent(data);
				} catch (error) {
					console.error(`[useHubEvents] Failed to parse ${eventType}:`, error);
				}
			});
		}

		function handleEvent(data: HubEvent) {
			console.log("[useHubEvents] Received event:", data.type);

			switch (data.type) {
				case "thread.created": {
					store.commit(
						events.threadCreated({
							id: data.thread.id,
							title: data.thread.title,
							status: data.thread.status,
							source_type: data.thread.sourceType,
							source_id: data.thread.sourceId,
							created_at: data.thread.createdAt,
							updated_at: data.thread.updatedAt,
						}),
					);
					break;
				}

				case "thread.updated": {
					store.commit(
						events.threadUpdated({
							id: data.thread.id,
							title: data.thread.title,
							status: data.thread.status,
							updated_at: data.thread.updatedAt,
						}),
					);
					break;
				}

				case "thread.completed": {
					store.commit(
						events.threadUpdated({
							id: data.threadId,
							status: "completed",
							updated_at: new Date().toISOString(),
						}),
					);
					break;
				}

				case "message": {
					store.commit(
						events.messageCreated({
							id: data.message.id,
							thread_id: data.message.threadId,
							role: data.message.role,
							content: data.message.content,
							created_at: data.message.createdAt,
						}),
					);
					break;
				}

				case "worker.status": {
					for (const worker of data.workers) {
						if (worker.status === "online") {
							store.commit(
								events.workerRegistered({
									id: worker.id,
									name: worker.name,
									tools: worker.tools
										? JSON.stringify(worker.tools)
										: undefined,
									status: worker.status,
									last_heartbeat: worker.lastHeartbeat,
								}),
							);
						} else {
							store.commit(
								events.workerUpdated({
									id: worker.id,
									status: worker.status,
									last_heartbeat: worker.lastHeartbeat,
								}),
							);
						}
					}
					break;
				}

				case "tool.progress": {
					store.commit(
						events.toolProgressUpdated({
							call_id: data.callId,
							progress: String(data.progress), // Convert number to string
							message: data.message,
						}),
					);
					break;
				}
			}
		}

		// Cleanup on unmount
		return () => {
			console.log("[useHubEvents] Closing SSE connection");
			eventSource.close();
			eventSourceRef.current = null;
		};
	}, [hubUrl, clientId, enabled, store]);
}
