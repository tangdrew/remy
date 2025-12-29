/**
 * useHubEvents - Hook for connecting to hub SSE stream for real-time events
 *
 * Uses shared types from @remy/core to ensure hub/client compatibility.
 * All event types match exactly what the hub sends.
 *
 * NOTE: State sync (threads, messages) is now handled via Durable Streams.
 * This hook is only used for real-time streaming events like:
 * - LLM response streaming (assistant.streaming.*)
 * - Tool progress updates
 * - Error notifications
 */

import type { ClientEvent, Message, Thread } from "@remy/core";
import { useEffect, useRef } from "react";
import { getEventsUrl } from "../lib/hub-client";

/** Tool call information for UI display */
export interface ToolCallInfo {
	callId: string;
	tool: string;
	arguments?: unknown;
}

/** Tool result information for UI display */
export interface ToolResultInfo {
	callId: string;
	result?: unknown;
	error?: string;
}

interface UseHubEventsOptions {
	/** Called when a new message is received (for UI notifications, not state updates) */
	onMessage?: (message: Message) => void;
	/** Called when assistant starts streaming */
	onStreamingStart?: (threadId: string) => void;
	/** Called for each chunk of assistant response */
	onStreamingDelta?: (threadId: string, delta: string) => void;
	/** Called when assistant finishes streaming */
	onStreamingEnd?: (threadId: string) => void;
	/** Called when a thread is completed */
	onThreadCompleted?: (threadId: string) => void;
	/** Called when a new thread is created (for UI notifications) */
	onThreadCreated?: (thread: Thread) => void;
	/** Called when a tool call is initiated */
	onToolCalling?: (info: ToolCallInfo) => void;
	/** Called when a tool call completes */
	onToolResult?: (info: ToolResultInfo) => void;
	/** Called on any error */
	onError?: (message: string, threadId?: string) => void;
}

/**
 * Connect to hub SSE stream for real-time events
 *
 * The hub sends events using Server-Sent Events with named event types.
 * Each event type matches the ClientEvent union from @remy/core.
 *
 * State updates (threads, messages) are synced via Durable Streams separately.
 * This hook handles ephemeral events like streaming deltas and progress updates.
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

		/**
		 * Handle incoming SSE events
		 *
		 * The hub sends events in two formats:
		 * 1. Named events: `event: <type>\ndata: <json>\n\n`
		 * 2. Default messages: `data: <json with type field>\n\n`
		 */

		// Handler for parsing and routing events
		const handleEvent = (eventType: string, data: string) => {
			// Skip empty or undefined data
			if (!data || data === "undefined") {
				return;
			}

			try {
				const payload = JSON.parse(data);
				const event = { type: eventType, ...payload } as ClientEvent;

				switch (event.type) {
					// Message events - notify UI but don't update state
					// State updates come via Durable Streams
					case "message": {
						const message = event.message;
						const messageWithDates: Message = {
							...message,
							createdAt: new Date(message.createdAt),
						};
						optionsRef.current.onMessage?.(messageWithDates);
						console.log("[SSE] Message event:", message.id);
						break;
					}

					// Thread created - notify UI but don't update state
					case "thread.created": {
						const thread = event.thread;
						const threadWithDates: Thread = {
							...thread,
							createdAt: new Date(thread.createdAt),
							updatedAt: new Date(thread.updatedAt),
						};
						optionsRef.current.onThreadCreated?.(threadWithDates);
						console.log("[SSE] Thread created:", thread.id);
						break;
					}

					case "thread.completed": {
						optionsRef.current.onThreadCompleted?.(event.threadId);
						console.log("[SSE] Thread completed:", event.threadId);
						break;
					}

					// Streaming events - these are real-time and ephemeral
					case "assistant.streaming.start": {
						optionsRef.current.onStreamingStart?.(event.threadId);
						console.log("[SSE] Streaming start:", event.threadId);
						break;
					}

					case "assistant.streaming.delta": {
						optionsRef.current.onStreamingDelta?.(event.threadId, event.delta);
						// Don't log every delta - too noisy
						break;
					}

					case "assistant.streaming.end": {
						optionsRef.current.onStreamingEnd?.(event.threadId);
						console.log("[SSE] Streaming end:", event.threadId);
						break;
					}

					case "error": {
						optionsRef.current.onError?.(event.message, event.threadId);
						console.error("[SSE] Error:", event.message);
						break;
					}

				// Tool events - forward to handlers
				case "tool.calling": {
					const toolInfo: ToolCallInfo = {
						callId: event.callId,
						tool: event.tool,
						arguments: event.arguments,
					};
					optionsRef.current.onToolCalling?.(toolInfo);
					console.log("[SSE] Tool calling:", event.tool, event.callId);
					break;
				}

				case "tool.result": {
					const resultInfo: ToolResultInfo = {
						callId: event.callId,
						result: event.result,
						error: event.error?.message,
					};
					optionsRef.current.onToolResult?.(resultInfo);
					console.log("[SSE] Tool result:", event.callId, event.error ? "error" : "success");
					break;
				}

				case "tool.progress":
					console.log("[SSE] Tool progress:", event.type);
					break;

					// Step events - log for debugging
					case "step.start":
					case "step.finish":
						console.log("[SSE] Step event:", event.type);
						break;

					// Reasoning events - log for debugging
					case "reasoning.start":
					case "reasoning.delta":
					case "reasoning.end":
						console.log("[SSE] Reasoning event:", event.type);
						break;

					// Thread lifecycle events - state comes via Durable Streams
					case "thread.cancelled":
					case "thread.subscribed":
					case "thread.unsubscribed":
					case "thread.renamed":
					case "thread.deleted":
						console.log("[SSE] Thread event:", event.type);
						break;

					// Approval events
					case "approval.requested":
					case "tool.approval.requested":
						console.log("[SSE] Approval event:", event.type);
						break;

					// Source events
					case "source.url":
					case "source.document":
						console.log("[SSE] Source event:", event.type);
						break;

					// Worker status
					case "worker.status":
						console.log("[SSE] Worker status event");
						break;

					default:
						console.warn("[SSE] Unknown event type:", event);
				}
			} catch (error) {
				console.error("[SSE] Failed to parse event:", error);
			}
		};

		// Listen for named events
		const eventTypes = [
			"message",
			"thread.created",
			"thread.completed",
			"thread.cancelled",
			"thread.subscribed",
			"thread.unsubscribed",
			"thread.renamed",
			"thread.deleted",
			"assistant.streaming.start",
			"assistant.streaming.delta",
			"assistant.streaming.end",
			"tool.calling",
			"tool.result",
			"tool.progress",
			"step.start",
			"step.finish",
			"reasoning.start",
			"reasoning.delta",
			"reasoning.end",
			"approval.requested",
			"tool.approval.requested",
			"source.url",
			"source.document",
			"worker.status",
			"error",
		];

		for (const eventType of eventTypes) {
			eventSource.addEventListener(eventType, (e) => {
				handleEvent(eventType, e.data);
			});
		}

		// Handle hub-specific events
		eventSource.addEventListener("connected", (e) => {
			console.log("[SSE] Hub confirmed connection:", e.data);
		});

		eventSource.addEventListener("ping", () => {
			// Keepalive ping from hub - silent
		});

		// Fallback: handle generic messages
		eventSource.onmessage = (event) => {
			if (!event.data || event.data === "undefined") {
				return;
			}

			try {
				const data = JSON.parse(event.data);
				if (data.type) {
					handleEvent(data.type, event.data);
				}
			} catch (error) {
				console.error("[SSE] Failed to parse message:", error);
			}
		};

		eventSource.onerror = () => {
			const state = eventSource.readyState;
			if (state === EventSource.CLOSED) {
				console.error("[SSE] Connection closed, will not reconnect");
			} else if (state === EventSource.CONNECTING) {
				console.log("[SSE] Reconnecting...");
			}
		};

		eventSourceRef.current = eventSource;

		// Cleanup on unmount
		return () => {
			console.log("[SSE] Disconnecting from hub events");
			eventSource.close();
		};
	}, []);
}
