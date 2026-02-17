/**
 * /chat/$threadId route - Conversation view
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads thread and messages for instant navigation
 * - loaderDeps extracts threadId from params for loader use
 *
 * AI Integration:
 * - Uses Zero mutations to create user message + assistant placeholder
 * - Triggers agent via local API endpoint (no external hub server needed)
 * - MessageBubble handles streaming via SSE internally
 *
 * Performance:
 * - Message parts are fetched in ONE batch query to avoid N+1 problem
 * - Parts are grouped by message ID and passed down to avoid per-message queries
 */

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConversationView } from "@/components/chat/ConversationView";
import { ResultsPanel } from "@/components/chat/ResultsPanel";
import { ResultsPanelProvider } from "@/components/chat/ResultsPanelContext";
import { Card } from "@/components/ui/card";
import { generateId, triggerRun } from "@/lib/hub-client";
import { mutators, queries, useQuery, useZero } from "@/store/zero";

export const Route = createFileRoute("/chat/$threadId")({
	component: RouteComponent,
	// Zero doesn't support SSR
	ssr: false,
	// Preload thread and its messages when navigating
	// Path params ($threadId) are available directly in params
	loader: async ({ context, params }) => {
		const { threadId } = params;
		// Preload both the thread and its messages in parallel
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.threads.byId({ id: threadId }));
		context.zero?.run(queries.messages.byThread({ threadId }));
	},
});

function RouteComponent() {
	const { threadId } = Route.useParams();
	const zero = useZero();

	// Track which message IDs are ready for SSE streaming
	// This is set after triggerRun completes, confirming the message exists in the database
	const [streamReadyMessageId, setStreamReadyMessageId] = useState<
		string | null
	>(null);

	// Use Zero queries directly for reactive access
	// This ensures we see the thread as soon as the optimistic update is applied
	const [threadRows] = useQuery(queries.threads.byId({ id: threadId }));
	const [messageRows] = useQuery(queries.messages.byThread({ threadId }));

	// Get all message IDs for batch parts query
	const messageIds = useMemo(() => messageRows.map((m) => m.id), [messageRows]);

	// Fetch ALL parts for ALL messages in ONE query (avoids N+1 problem)
	const [allParts] = useQuery(queries.messageParts.byMessages({ messageIds }));

	// Group parts by message ID and sort by part_index for chronological ordering
	const partsByMessageId = useMemo(() => {
		const map = new Map<string, typeof allParts>();
		for (const part of allParts || []) {
			const existing = map.get(part.message_id) || [];
			existing.push(part);
			map.set(part.message_id, existing);
		}
		// Sort each message's parts by part_index to ensure chronological order
		for (const [, parts] of map) {
			parts.sort((a, b) => a.part_index - b.part_index);
		}
		return map;
	}, [allParts]);

	// Convert Zero thread row to app Thread type
	const threadRow = threadRows[0];
	const thread = useMemo(() => {
		if (!threadRow) return null;

		return {
			id: threadRow.id,
			title: threadRow.title || "Untitled Conversation",
			status: (threadRow.status ?? "active") as
				| "active"
				| "archived"
				| "resolved",
			preview: "",
			messageCount: messageRows.length,
			createdAt: new Date(threadRow.created_at ?? 0),
			updatedAt: new Date(threadRow.updated_at ?? 0),
		};
	}, [threadRow, messageRows.length]);

	// Check if any message is currently streaming
	const isStreaming = useMemo(() => {
		return messageRows.some(
			(row) => row.role === "assistant" && row.status === "streaming",
		);
	}, [messageRows]);

	// Auto-detect already-streaming messages (e.g., page refresh or navigating to active thread)
	// and set streamReadyMessageId so the SSE connection is established
	useEffect(() => {
		if (!streamReadyMessageId) {
			const streamingMessage = messageRows.find(
				(m) => m.role === "assistant" && m.status === "streaming",
			);
			if (streamingMessage) {
				setStreamReadyMessageId(streamingMessage.id);
			}
		}
	}, [streamReadyMessageId, messageRows]);

	// Clear streamReadyMessageId when the message is no longer streaming
	// This happens when the agent completes and the status changes to "completed"
	useEffect(() => {
		if (streamReadyMessageId) {
			const message = messageRows.find((m) => m.id === streamReadyMessageId);
			if (message && message.status !== "streaming") {
				setStreamReadyMessageId(null);
			}
		}
	}, [streamReadyMessageId, messageRows]);

	const handleSendMessage = useCallback(
		async (content: string) => {
			// Generate IDs for both messages upfront
			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			// Create user message + assistant placeholder via Zero mutation
			// This provides optimistic update - messages appear immediately
			await zero.mutate(
				mutators.messages.send({
					threadId,
					content,
					userMessageId,
					assistantMessageId,
					userPartId,
					timestamp,
				}),
			);

			// Trigger the agent to generate a response
			// The agent runs server-side and streams results via SSE
			// Pass user message data so server can ensure it exists before querying
			try {
				await triggerRun(threadId, {
					assistantMessageId,
					userMessageId,
					userPartId,
					userContent: content,
					timestamp,
				});

				// Now that triggerRun has confirmed the message exists in the database,
				// mark it as ready for SSE streaming
				setStreamReadyMessageId(assistantMessageId);
			} catch (error) {
				console.error("Failed to trigger AI run:", error);
			}
		},
		[threadId, zero],
	);

	// Keyboard shortcuts for tool operations
	// 'e' = expand all tools
	// 'c' = collapse all tools
	// 'r' = retry last failed tool
	// Note: These only activate without modifier keys to avoid hijacking system shortcuts
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			// CRITICAL: Never intercept shortcuts with Cmd/Ctrl modifier
			// This ensures system shortcuts like Cmd+C (copy) always work
			if (event.metaKey || event.ctrlKey || event.altKey) {
				return;
			}

			// Ignore if user is typing in an input element
			const target = event.target as HTMLElement;
			if (
				target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.isContentEditable
			) {
				return;
			}

			// Dispatch custom events for tool operations
			switch (event.key.toLowerCase()) {
				case "e":
					event.preventDefault();
					window.dispatchEvent(new CustomEvent("expand-all-tools"));
					break;
				case "c":
					event.preventDefault();
					window.dispatchEvent(new CustomEvent("collapse-all-tools"));
					break;
				case "r":
					event.preventDefault();
					window.dispatchEvent(new CustomEvent("retry-last-failed"));
					break;
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	if (!thread) {
		return (
			<div className="container mx-auto p-6 max-w-4xl">
				<Card className="p-8 text-center">
					<h2 className="text-xl font-semibold mb-2">Thread not found</h2>
					<p className="text-muted-foreground">
						The conversation you're looking for doesn't exist.
					</p>
				</Card>
			</div>
		);
	}

	return (
		<ResultsPanelProvider>
			<div className="flex h-full w-full">
				<div className="flex-1 min-w-0">
					<ConversationView
						thread={thread}
						messages={messageRows}
						partsByMessageId={partsByMessageId}
						onSendMessage={handleSendMessage}
						isStreaming={isStreaming}
						streamReadyMessageId={streamReadyMessageId}
					/>
				</div>
				<ResultsPanel />
			</div>
		</ResultsPanelProvider>
	);
}
