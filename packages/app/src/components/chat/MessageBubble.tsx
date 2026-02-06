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
import { AlertCircle, Bot, User } from "lucide-react";
import { memo, useMemo } from "react";
import { useMessageStream } from "@/hooks";
import type { MessagePart as ZeroMessagePart } from "@/store/zero-schema";
import { Markdown } from "./Markdown";
import { MessagePart } from "./MessagePart";
import { ToolUseBlock, type ToolUsePart } from "./ToolUseBlock";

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
	/** Whether the server has confirmed this message exists and is ready for SSE streaming */
	streamReady?: boolean;
}

export const MessageBubble = memo(function MessageBubble({
	message,
	parts: preFetchedParts,
	toolCallRenderer,
	toolResultRenderer,
	streamReady = false,
}: MessageBubbleProps) {
	const isUser = message.role === "user";
	const messageStatus = message.status || "completed";
	const isStreaming = messageStatus === "streaming";

	// Determine if we should attempt SSE connection
	// Only connect if message is streaming AND server has confirmed it exists in database
	const shouldConnectToStream = isStreaming && streamReady;

	// Get streaming parts if message is streaming and ready for SSE
	// Pass "streaming" status only when we should actually connect, otherwise "completed" to prevent connection
	const { parts: streamingParts, isConnected, streamComplete } = useMessageStream(
		message.id,
		shouldConnectToStream ? "streaming" : "completed",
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
				// Timestamps - use part timestamp if available, or current time for live streaming
				started_at: part.startedAt,
				completed_at: part.completedAt,
				created_at: part.createdAt,
			}));
	}, [streamingParts]);

	// Use streaming parts while streaming, pre-fetched parts when complete
	// When stream is complete but message status hasn't updated yet, use Zero parts
	// to avoid stale streaming data during the SSE→Zero transition
	const useStreamingParts = isStreaming && !streamComplete;
	const parts = useStreamingParts ? normalizedStreamingParts : preFetchedParts || [];

	// Group tool_call and tool_result parts by tool_call_id
	// Returns array of: { type: 'text'|'reasoning', part } | { type: 'tool', call, result? }
	// Handles self-contained worker parts where tool_result data is on the tool_call row itself
	const groupedParts = useMemo(() => {
		const result: Array<
			| { type: "text" | "reasoning"; part: (typeof parts)[0] }
			| { type: "tool"; call: ToolUsePart; result?: ToolUsePart }
		> = [];
		const toolCallMap = new Map<
			string,
			{ call?: ToolUsePart; result?: ToolUsePart }
		>();

		// First pass: collect all tool calls and results by tool_call_id
		for (const part of parts) {
			if (part.type === "tool_call" && part.tool_call_id) {
				const existing = toolCallMap.get(part.tool_call_id) || {};
				existing.call = part as ToolUsePart;
				// Self-contained worker parts: tool_call has tool_result/tool_error data directly
				// Treat the same part as both call and result
				if (part.tool_result !== undefined && part.tool_result !== null || part.tool_error !== undefined && part.tool_error !== null) {
					existing.result = part as ToolUsePart;
				}
				toolCallMap.set(part.tool_call_id, existing);
			} else if (part.type === "tool_result" && part.tool_call_id) {
				const existing = toolCallMap.get(part.tool_call_id) || {};
				existing.result = part as ToolUsePart;
				toolCallMap.set(part.tool_call_id, existing);
			}
		}

		// Second pass: build ordered result array
		const seenToolCallIds = new Set<string>();
		for (const part of parts) {
			if (part.type === "text" || part.type === "reasoning") {
				// Skip empty text parts (created for interleaving but never filled)
				if ((part.type === "text") && !part.content) continue;
				result.push({ type: part.type as "text" | "reasoning", part });
			} else if (part.type === "tool_call" && part.tool_call_id) {
				// Only add tool group once (when we see the call)
				if (!seenToolCallIds.has(part.tool_call_id)) {
					seenToolCallIds.add(part.tool_call_id);
					const group = toolCallMap.get(part.tool_call_id);
					if (group?.call) {
						result.push({
							type: "tool",
							call: group.call,
							result: group.result,
						});
					}
				}
			}
			// tool_result parts are handled via the tool_call grouping
		}

		return result;
	}, [parts]);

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
					{showStreamingIndicator && groupedParts.length === 0 && (
						<div className="flex items-center gap-3 text-muted-foreground py-1">
							<div className="flex items-center gap-1">
								<span className="size-1.5 rounded-full bg-current animate-pulse" />
								<span className="size-1.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
								<span className="size-1.5 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
							</div>
							<span className="text-xs">
								{isConnected ? "Thinking..." : "Starting..."}
							</span>
						</div>
					)}

					{/* Render grouped parts */}
					{shouldRenderParts && groupedParts.length > 0 && (
						<div className="space-y-2">
							{groupedParts.map((item, idx) => {
								if (item.type === "tool") {
									// Check if there's a custom renderer for this tool
									// If so, render the call part via MessagePart which will use the custom renderer
									const toolName = item.call.tool_name;
									if (toolCallRenderer && toolName) {
										const customRender = toolCallRenderer(
											toolName,
											item.call.tool_arguments,
											item.call.status,
										);
										if (customRender !== null) {
											// Use MessagePart for custom-rendered tools (it will use the custom renderer)
											return (
												<MessagePart
													key={item.call.tool_call_id || idx}
													part={item.call as unknown as Parameters<typeof MessagePart>[0]["part"]}
													toolCallRenderer={toolCallRenderer}
													toolResultRenderer={toolResultRenderer}
												/>
											);
										}
									}
									// No custom renderer, use default ToolUseBlock
									return (
										<ToolUseBlock
											key={item.call.tool_call_id || idx}
											call={item.call}
											result={item.result}
										/>
									);
								}
								return (
									<MessagePart
										key={item.part.part_index}
										part={item.part}
										toolCallRenderer={toolCallRenderer}
										toolResultRenderer={toolResultRenderer}
									/>
								);
							})}
						</div>
					)}

					{/* Message-level error display */}
					{messageStatus === "error" && message.error && (
						<div className="flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-700 dark:text-red-400">
							<AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
							<span>{message.error}</span>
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
