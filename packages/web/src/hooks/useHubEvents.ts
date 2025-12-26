/**
 * useHubEvents - Hook for connecting to hub SSE stream
 * Updates TanStack DB store when events arrive
 */

import type { Message, Thread } from "@remy/core";
import { useEffect, useRef } from "react";
import { getEventsUrl } from "../lib/hub-client";
import { threadsCollection } from "../store";

interface HubEvent {
	type: "message_created" | "thread_created" | "thread_updated";
	data: Message | Thread;
}

interface UseHubEventsOptions {
	onMessageCreated?: (message: Message) => void;
}

/**
 * Connect to hub SSE stream and update store on events
 */
export function useHubEvents(options: UseHubEventsOptions = {}) {
	const eventSourceRef = useRef<EventSource | null>(null);
	const optionsRef = useRef(options);
	optionsRef.current = options;

	useEffect(() => {
		const eventsUrl = getEventsUrl();
		const eventSource = new EventSource(eventsUrl);

		eventSource.onopen = () => {
			console.log("[SSE] Connected to hub events");
		};

		eventSource.onmessage = (event) => {
			try {
				const hubEvent = JSON.parse(event.data) as HubEvent;

				switch (hubEvent.type) {
					case "thread_created":
					case "thread_updated": {
						const thread = hubEvent.data as Thread;
						// Convert date strings to Date objects
						const threadWithDates = {
							...thread,
							createdAt: new Date(thread.createdAt),
							updatedAt: new Date(thread.updatedAt),
						};
						threadsCollection.insert(threadWithDates);
						console.log("[SSE] Thread event:", hubEvent.type, thread.id);
						break;
					}

					case "message_created": {
						const message = hubEvent.data as Message;
						// Convert date strings to Date objects
						const messageWithDates = {
							...message,
							createdAt: new Date(message.createdAt),
						};
						// Call the callback if provided
						optionsRef.current.onMessageCreated?.(messageWithDates);
						console.log("[SSE] Message created:", message.id);
						break;
					}

					default:
						console.warn("[SSE] Unknown event type:", hubEvent);
				}
			} catch (error) {
				console.error("[SSE] Failed to parse event:", error);
			}
		};

		eventSource.onerror = (error) => {
			console.error("[SSE] Connection error:", error);
			// EventSource will automatically reconnect
		};

		eventSourceRef.current = eventSource;

		// Cleanup on unmount
		return () => {
			console.log("[SSE] Disconnecting from hub events");
			eventSource.close();
		};
	}, []);
}
