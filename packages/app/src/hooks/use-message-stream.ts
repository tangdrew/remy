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
}

interface UseMessageStreamReturn {
	parts: Map<number, StreamedPart>;
	isConnected: boolean;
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

	useEffect(() => {
		// Only connect when we have a message ID and it's streaming
		if (!messageId || messageStatus !== "streaming") {
			setParts(new Map());
			return;
		}

		const eventSource = new EventSource(getMessageStreamUrl(messageId));

		eventSource.onopen = () => setIsConnected(true);

		// Handle new part creation
		eventSource.addEventListener("part", (e) => {
			const data = JSON.parse(e.data);
			setParts((prev) => {
				const next = new Map(prev);
				next.set(data.index, { ...next.get(data.index), ...data });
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
			setParts((prev) => {
				const next = new Map(prev);
				const part = next.get(index);
				if (part) {
					next.set(index, { ...part, status: "completed" });
				}
				return next;
			});
		});

		// Handle stream completion
		eventSource.addEventListener("complete", () => {
			eventSource.close();
			setIsConnected(false);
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

	return { parts, isConnected, streamedContent };
}
