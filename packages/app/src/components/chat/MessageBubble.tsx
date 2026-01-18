/**
 * MessageBubble - Role-based message display with parts-based content
 *
 * Receives pre-fetched parts from parent to avoid N+1 queries.
 * Supports streaming via useMessageStream hook for real-time updates.
 *
 * Performance optimizations:
 * - Component is memoized with React.memo
 * - Parts are passed from parent (batch-fetched) instead of querying per-message
 * - Streaming parts override passed parts during active streaming
 * - Text and tool rendering is delegated to memoized sub-components
 */

import { formatDistanceToNow } from "date-fns";
import { Bot, Loader2, User } from "lucide-react";
import { memo, useMemo } from "react";
import { useMessageStream } from "@/hooks";
import type { MessagePart as ZeroMessagePart } from "@/store/zero-schema";
import { Markdown } from "./Markdown";
import { MessagePart } from "./MessagePart";

/**
 * Zero message row type (snake_case from database)
 */
interface ZeroMessage {
	id: string;
	thread_id: string;
	role: string;
	content: string;
	status: string | null;
	error: string | null;
	created_at: number | null;
}

interface MessageBubbleProps {
	message: ZeroMessage;
	/** Pre-fetched parts from parent (avoids N+1 queries) */
	parts?: ZeroMessagePart[];
	/** Custom renderer for specific tool calls (e.g., AskUserQuestion) */
	toolCallRenderer?: (
		toolName: string,
		args: unknown,
		status: string | null | undefined,
	) => React.ReactNode | null;
	/** Custom renderer for specific tool results (e.g., InputRequestCard) */
	toolResultRenderer?: (
		toolName: string,
		result: unknown,
		error: unknown,
	) => React.ReactNode | null;
}

export const MessageBubble = memo(function MessageBubble({
	message,
	parts: preFetchedParts,
	toolCallRenderer,
	toolResultRenderer,
}: MessageBubbleProps) {
	const isUser = message.role === "user";
	const messageStatus = message.status || "completed";
	const isStreaming = messageStatus === "streaming";

	// Get streaming parts if message is streaming
	const { parts: streamingParts, isConnected } = useMessageStream(
		message.id,
		messageStatus,
	);

	// Normalize streaming parts to match Zero parts structure
	const normalizedStreamingParts = useMemo(() => {
		return Array.from(streamingParts.values())
			.sort((a, b) => a.index - b.index)
			.map((part) => ({
				part_index: part.index,
				type: part.type,
				status: part.status,
				content: part.content || "",
				tool_call_id: part.toolCallId,
				tool_name: part.toolName,
				tool_arguments: part.arguments,
				tool_result: part.result,
				tool_error: part.error,
			}));
	}, [streamingParts]);

	// Use streaming parts while streaming, pre-fetched parts when complete
	// This avoids per-message queries entirely
	const parts = isStreaming ? normalizedStreamingParts : preFetchedParts || [];

	// Format timestamp
	const timestamp = useMemo(() => {
		return message.created_at ? new Date(message.created_at) : new Date();
	}, [message.created_at]);

	// Determine if we're actively streaming (streaming status OR connected to SSE)
	const showStreamingIndicator = isStreaming || isConnected;

	// Check if we should render parts (has parts or is streaming)
	const shouldRenderParts = parts.length > 0 || isStreaming;

	return (
		<div className="group flex gap-4 py-3 px-2 -mx-2 hover:bg-muted/30 rounded-lg transition-colors">
			<div
				className={`shrink-0 w-6 h-6 rounded-sm mt-0.5 flex items-center justify-center ${
					isUser
						? "bg-primary text-primary-foreground"
						: "bg-muted text-muted-foreground"
				}`}
			>
				{isUser ? (
					<User className="h-3.5 w-3.5" />
				) : (
					<Bot className="h-3.5 w-3.5" />
				)}
			</div>

			<div className="flex-1 min-w-0 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">
						{isUser ? "User" : "Remy"}
					</span>
					<span className="text-[10px] text-muted-foreground font-mono">
						{formatDistanceToNow(timestamp, { addSuffix: true })}
					</span>
				</div>

				<div className="text-sm leading-relaxed text-foreground/90">
					{/* Show streaming indicator if waiting for content */}
					{showStreamingIndicator && parts.length === 0 && (
						<div className="flex items-center gap-2 text-muted-foreground">
							<Loader2 className="size-4 animate-spin" />
							<span>Thinking...</span>
						</div>
					)}

					{/* Render parts using MessagePart component */}
					{shouldRenderParts && parts.length > 0 && (
						<div className="space-y-2">
							{parts.map((part) => (
								<MessagePart
									key={part.part_index}
									part={part}
									toolCallRenderer={toolCallRenderer}
									toolResultRenderer={toolResultRenderer}
								/>
							))}
						</div>
					)}

					{/* Fallback to legacy content if no parts and not streaming */}
					{!shouldRenderParts && message.content && (
						<Markdown>{message.content}</Markdown>
					)}
				</div>
			</div>
		</div>
	);
});
