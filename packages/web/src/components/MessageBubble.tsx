/**
 * MessageBubble - Individual message display with role-based styling
 */

import type { Message } from "@remy/core";
import { Loader2, Sparkles, User } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useMessageStream } from "../hooks/useMessageStream";
import { queries, useQuery } from "../store/zero";
import { Markdown } from "./Markdown";
import { MessagePart } from "./MessagePart";
import { TaskMentionChip } from "./TaskMentionChip";

interface MessageBubbleProps {
	message: Message;
}

/**
 * Parse message content and replace @task[id](title) mentions with TaskMentionChip components
 *
 * @param content - Raw message content with task mention markers
 * @returns Array of strings and JSX elements to render
 */
function renderContentWithMentions(content: string): ReactNode[] {
	const MENTION_PATTERN = /@task\[([^\]]+)\]\(([^)]+)\)/g;
	const parts: ReactNode[] = [];
	let lastIndex = 0;

	// Find all matches
	const matches = Array.from(content.matchAll(MENTION_PATTERN));

	for (const match of matches) {
		// Add text before match
		if (match.index !== undefined && match.index > lastIndex) {
			parts.push(content.slice(lastIndex, match.index));
		}

		// Add chip for match
		if (match.index !== undefined) {
			parts.push(
				<TaskMentionChip
					key={match.index}
					taskId={match[1]}
					title={match[2]}
				/>,
			);

			lastIndex = match.index + match[0].length;
		}
	}

	// Add remaining text
	if (lastIndex < content.length) {
		parts.push(content.slice(lastIndex));
	}

	return parts;
}

export function MessageBubble({ message }: MessageBubbleProps) {
	const isUser = message.role === "user";
	const isSystem = message.role === "system";

	// Get message parts from Zero database (for completed messages)
	const [zeroParts] = useQuery(
		queries.messageParts.byMessage({ messageId: message.id }),
	);

	// Get streaming parts if message is streaming
	// @ts-expect-error - status field exists in database but not in core Message type yet
	const messageStatus = message.status || "completed";
	const { parts: streamingParts } = useMessageStream(message.id, messageStatus);

	// Use streaming parts while streaming, Zero parts when complete
	const isStreaming = messageStatus === "streaming";

	// Normalize streaming parts to match Zero parts structure
	const normalizedStreamingParts = Array.from(streamingParts.values())
		.sort((a, b) => a.index - b.index)
		.map((part) => ({
			part_index: part.index,
			type: part.type,
			status: part.status,
			content: part.content,
			tool_call_id: part.toolCallId,
			tool_name: part.toolName,
			tool_arguments: part.arguments,
			tool_result: part.result,
			tool_error: part.error,
		}));

	const parts = isStreaming ? normalizedStreamingParts : zeroParts || [];

	// Format timestamp (Zero uses created_at, core Message type uses createdAt)
	// @ts-expect-error - Zero uses snake_case while core type uses camelCase
	const createdAt = message.created_at || message.createdAt;
	const timestamp = createdAt
		? new Date(createdAt).toLocaleString(undefined, {
				hour: "numeric",
				minute: "numeric",
			})
		: "";

	if (isSystem) {
		return (
			<div className="flex w-full justify-center py-4">
				<div className="text-xs text-muted-foreground bg-accent/30 px-3 py-1 rounded-full border border-border/50">
					{message.content}
				</div>
			</div>
		);
	}

	// For user messages, use legacy content rendering (with task mentions)
	// For assistant messages with parts (or streaming), render parts instead
	const shouldRenderParts = !isUser && (parts.length > 0 || isStreaming);

	return (
		<div
			className={cn(
				"group flex w-full gap-4 px-6 py-6 transition-colors hover:bg-card/30",
				// No row-reverse, keep linear document flow
			)}
		>
			{/* Avatar column */}
			<div className="flex-shrink-0 pt-1">
				<Avatar
					className={cn(
						"size-7 border border-border/50 shadow-sm",
						isUser ? "bg-muted" : "bg-primary/10",
					)}
				>
					<AvatarFallback
						className={cn(
							"text-[10px] font-medium",
							isUser ? "text-muted-foreground" : "text-primary",
						)}
					>
						{isUser ? (
							<User className="size-4" />
						) : (
							<Sparkles className="size-4" />
						)}
					</AvatarFallback>
				</Avatar>
			</div>

			{/* Content column */}
			<div className="flex-1 min-w-0 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-xs font-semibold text-foreground/80">
						{isUser ? "You" : "Remy"}
					</span>
					<span className="text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
						{timestamp}
					</span>
				</div>

				{/* Render parts if available, otherwise fallback to content */}
				{shouldRenderParts ? (
					<div className="space-y-2">
						{parts.map((part) => (
							<MessagePart key={part.part_index} part={part} />
						))}
						{isStreaming && parts.length === 0 && (
							<div className="flex items-center gap-2 text-sm text-muted-foreground">
								<Loader2 className="size-4 animate-spin" />
								<span>Thinking...</span>
							</div>
						)}
					</div>
				) : (
					<div className="text-sm leading-relaxed text-foreground/90 markdown-content">
						{isUser && message.content.includes("@task[") ? (
							<div>{renderContentWithMentions(message.content)}</div>
						) : (
							<Markdown>{message.content}</Markdown>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
