/**
 * Hook for streaming AI message responses via SSE
 *
 * Connects to the hub's message stream endpoint and processes
 * real-time updates including text deltas, tool calls, and completion events.
 */

import { useEffect, useState } from "react";
import { getMessageStreamUrl } from "@/lib/hub-client";

interface StreamedPart {
	index: number;
	type: "text" | "tool_call" | "tool_result" | "reasoning";
	status: "pending" | "streaming" | "completed" | "error";
	content?: string;
	toolCallId?: string;
	toolName?: string;
	arguments?: unknown;
	result?: unknown;
	error?: unknown;
	/** Timestamp when the part started (ms since epoch) */
	startedAt?: number;
	/** Timestamp when the part completed (ms since epoch) */
	completedAt?: number;
	/** Timestamp when the part was created (ms since epoch) */
	createdAt?: number;
}

interface UseMessageStreamReturn {
	parts: Map<number, StreamedPart>;
	isConnected: boolean;
	/** True when the stream has received a 'complete' event */
	streamComplete: boolean;
	streamedContent: string;
}

/**
 * Subscribe to SSE stream for a message being generated
 *
 * @param messageId - The assistant message ID to stream
 * @param messageStatus - Current status of the message ('streaming' to connect)
 * @returns Object with parts map, connection status, and aggregated content
 */
export function useMessageStream(
	messageId: string | null,
	messageStatus: string,
): UseMessageStreamReturn {
	const [parts, setParts] = useState<Map<number, StreamedPart>>(new Map());
	const [isConnected, setIsConnected] = useState(false);
	const [streamComplete, setStreamComplete] = useState(false);

	useEffect(() => {
		// Only connect when we have a message ID and it's streaming
		if (!messageId || messageStatus !== "streaming") {
			setParts(new Map());
			setStreamComplete(false);
			return;
		}

		const eventSource = new EventSource(getMessageStreamUrl(messageId));

		eventSource.onopen = () => setIsConnected(true);

		// Handle new part creation
		eventSource.addEventListener("part", (e) => {
			const data = JSON.parse(e.data);
			const now = Date.now();
			setParts((prev) => {
				const next = new Map(prev);
				const existing = next.get(data.index);
				next.set(data.index, {
					...existing,
					index: data.index,
					type: data.type,
					status: data.status,
					content: data.content || existing?.content || "",
					// Map SSE field names (snake_case from PartInfo) to StreamedPart fields (camelCase)
					toolCallId: data.tool_call_id || existing?.toolCallId,
					toolName: data.tool_name || existing?.toolName,
					arguments: data.tool_arguments || existing?.arguments,
					result: data.tool_result || existing?.result,
					error: data.tool_error || existing?.error,
					// Set timestamps - preserve existing startedAt, set createdAt on first creation
					startedAt: existing?.startedAt || now,
					createdAt: existing?.createdAt || now,
				});
				return next;
			});
		});

		// Handle text deltas (incremental content updates)
		eventSource.addEventListener("delta", (e) => {
			const { index, delta } = JSON.parse(e.data);
			setParts((prev) => {
				const next = new Map(prev);
				const part = next.get(index);
				if (part) {
					next.set(index, {
						...part,
						content: (part.content || "") + delta,
					});
				}
				return next;
			});
		});

		// Handle part completion
		eventSource.addEventListener("part_done", (e) => {
			const { index } = JSON.parse(e.data);
			const now = Date.now();
			setParts((prev) => {
				const next = new Map(prev);
				const part = next.get(index);
				if (part) {
					// Don't override error status with completed
					const status = part.status === "error" ? "error" : "completed";
					next.set(index, { ...part, status, completedAt: now });
				}
				return next;
			});
		});

		// Handle stream completion
		eventSource.addEventListener("complete", () => {
			eventSource.close();
			setIsConnected(false);
			setStreamComplete(true);
		});

		// Handle errors
		eventSource.addEventListener("error", () => {
			eventSource.close();
			setIsConnected(false);
		});

		return () => eventSource.close();
	}, [messageId, messageStatus]);

	// Aggregate all text content from parts
	const streamedContent = Array.from(parts.values())
		.filter((p) => p.type === "text")
		.sort((a, b) => a.index - b.index)
		.map((p) => p.content || "")
		.join("");

	return { parts, isConnected, streamComplete, streamedContent };
}
