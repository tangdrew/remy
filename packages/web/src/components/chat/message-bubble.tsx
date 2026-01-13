/**
 * MessageBubble - Individual message display with role-based styling
 * Renders user and assistant messages with avatars, timestamps, and content
 * Supports parts-based rendering (text, tool calls, tool results, reasoning)
 */

import { Loader2, Sparkles, User } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useMessageStream } from "../../hooks/useMessageStream";
import { queries, useQuery } from "../../store/zero";
import { Markdown } from "../Markdown";
import { TaskMentionChip } from "../TaskMentionChip";
import { ToolUseCard } from "./tool-use-card";
import { HabitCheckinForm } from "../habits/HabitCheckinForm";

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
	className?: string;
}

/**
 * Parse message content and replace @task[id](title) mentions with TaskMentionChip components
 */
function renderContentWithMentions(content: string): ReactNode[] {
	const MENTION_PATTERN = /@task\[([^\]]+)\]\(([^)]+)\)/g;
	const parts: ReactNode[] = [];
	let lastIndex = 0;

	const matches = Array.from(content.matchAll(MENTION_PATTERN));

	for (const match of matches) {
		if (match.index !== undefined && match.index > lastIndex) {
			parts.push(content.slice(lastIndex, match.index));
		}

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

	if (lastIndex < content.length) {
		parts.push(content.slice(lastIndex));
	}

	return parts;
}

/**
 * Render a single message part based on type
 */
function MessagePartContent({ part }: { part: {
	part_index: number;
	type: string;
	status?: string | null;
	content?: string | null;
	tool_call_id?: string | null;
	tool_name?: string | null;
	tool_arguments?: unknown;
	tool_result?: unknown;
	tool_error?: unknown;
} }) {
	// Text content
	if (part.type === "text" && part.content) {
		return (
			<div className="text-sm leading-relaxed text-foreground/90">
				<Markdown>{part.content}</Markdown>
			</div>
		);
	}

	// Reasoning content (extended thinking)
	if (part.type === "reasoning" && part.content) {
		return (
			<div className="my-3 rounded-md border border-purple-500/20 bg-purple-500/5 p-3">
				<div className="mb-2 flex items-center gap-2 text-xs font-medium text-purple-600 dark:text-purple-400">
					<span>💭 Reasoning</span>
				</div>
				<div className="text-sm leading-relaxed text-foreground/80">
					<Markdown>{part.content}</Markdown>
				</div>
			</div>
		);
	}

	// Tool call
	if (part.type === "tool_call" && part.tool_name) {
		return (
			<ToolUseCard
				toolName={part.tool_name}
				status={part.status}
				arguments={part.tool_arguments}
			/>
		);
	}

	// Tool result - Special rendering for habit_checkin
	if (part.type === "tool_result" && part.tool_call_id) {
		const resultData = part.tool_result as unknown;
		if (
			resultData &&
			typeof resultData === "object" &&
			"success" in resultData &&
			"entry" in resultData &&
			resultData.entry &&
			typeof resultData.entry === "object" &&
			"habitName" in resultData.entry
		) {
			return (
				<HabitCheckinForm
					result={
						resultData as {
							success: boolean;
							entry: {
								id: string;
								habitId: string;
								habitName: string;
								date: string;
								completed: boolean;
								value?: number;
								notes?: string;
							};
							message?: string;
							error?: string;
						}
					}
				/>
			);
		}
	}

	// Tool result - General rendering
	if (part.type === "tool_result" && part.tool_name) {
		return (
			<ToolUseCard
				toolName={part.tool_name}
				status="completed"
				result={part.tool_result}
				error={part.tool_error}
			/>
		);
	}

	return null;
}

/**
 * MessageBubble - Display a chat message with role-based styling
 *
 * Simple interface: Just pass a Zero message object
 * Deep implementation: Handles streaming, parts rendering, mentions, markdown
 */
export function MessageBubble({ message, className }: MessageBubbleProps) {
	const isUser = message.role === "user";
	const isSystem = message.role === "system";

	// Get message parts from Zero database (for completed messages)
	const [zeroParts] = useQuery(
		queries.messageParts.byMessage({ messageId: message.id }),
	);

	// Get streaming parts if message is streaming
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

	// Format timestamp
	const timestamp = message.created_at
		? new Date(message.created_at).toLocaleString(undefined, {
				hour: "numeric",
				minute: "numeric",
			})
		: "";

	// System messages (centered, pill-style)
	if (isSystem) {
		return (
			<div className="flex w-full justify-center py-4">
				<div className="rounded-full border border-border/50 bg-accent/30 px-3 py-1 text-xs text-muted-foreground">
					{message.content}
				</div>
			</div>
		);
	}

	// Render parts if available, otherwise fallback to content
	const shouldRenderParts = parts.length > 0 || isStreaming;

	return (
		<div
			className={cn(
				"group flex w-full gap-4 px-6 py-6 transition-colors hover:bg-card/30",
				className,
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
						{isUser ? <User className="size-4" /> : <Sparkles className="size-4" />}
					</AvatarFallback>
				</Avatar>
			</div>

			{/* Content column */}
			<div className="min-w-0 flex-1 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-xs font-semibold text-foreground/80">
						{isUser ? "You" : "Remy"}
					</span>
					<span className="text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
						{timestamp}
					</span>
				</div>

				{/* Render parts if available, otherwise fallback to content */}
				{shouldRenderParts ? (
					<div className="space-y-2">
						{parts.map((part) => (
							<MessagePartContent key={part.part_index} part={part} />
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
