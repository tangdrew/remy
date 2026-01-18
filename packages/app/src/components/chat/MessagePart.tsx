/**
 * MessagePart - Renders individual message parts by type
 *
 * Handles rendering for:
 * - text: Markdown-formatted content
 * - tool_call: Tool invocation with arguments
 * - tool_result: Tool execution result or error
 * - reasoning: Extended thinking content
 *
 * Each part type is memoized separately to prevent re-renders.
 */

import {
	Brain,
	CheckCircle,
	ChevronDown,
	ChevronRight,
	Loader2,
	Terminal,
	XCircle,
} from "lucide-react";
import { memo, useState } from "react";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";

interface MessagePartData {
	part_index: number;
	type: string;
	status?: string | null;
	content?: string | null;
	tool_call_id?: string | null;
	tool_name?: string | null;
	tool_arguments?: unknown;
	tool_result?: unknown;
	tool_error?: unknown;
}

interface MessagePartProps {
	part: MessagePartData;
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

/**
 * Format tool name for display
 */
function formatToolName(name: string): string {
	const toolName = name.includes("__") ? name.split("__").pop() || name : name;
	return toolName
		.split("_")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

/**
 * Format JSON for display
 */
function formatValue(value: unknown): string {
	if (value === undefined || value === null) {
		return "null";
	}
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}

/**
 * Text part component - renders markdown content
 */
const TextPart = memo(function TextPart({ content }: { content: string }) {
	return (
		<div className="text-sm leading-relaxed text-foreground/90">
			<Markdown>{content}</Markdown>
		</div>
	);
});

/**
 * Reasoning part component - renders extended thinking
 */
const ReasoningPart = memo(function ReasoningPart({
	content,
}: {
	content: string;
}) {
	return (
		<div className="my-2 rounded-md border border-purple-500/20 bg-purple-500/5 p-3">
			<div className="mb-2 flex items-center gap-2 text-xs font-medium text-purple-600 dark:text-purple-400">
				<Brain className="size-3" />
				<span>Reasoning</span>
			</div>
			<div className="text-sm leading-relaxed text-foreground/80">
				<Markdown>{content}</Markdown>
			</div>
		</div>
	);
});

/**
 * Tool call part component - renders tool invocation
 */
const ToolCallPart = memo(function ToolCallPart({
	toolName,
	toolArguments,
	status,
}: {
	toolName: string;
	toolArguments?: unknown;
	status?: string | null;
}) {
	const [isExpanded, setIsExpanded] = useState(false);
	const isCompleted = status === "completed";
	const isPending = status === "pending" || status === "streaming";

	return (
		<div className="my-2 rounded-md border border-blue-500/20 bg-blue-500/5 p-3">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<Terminal className="size-3 text-blue-600 dark:text-blue-400" />
					<span className="text-xs font-medium text-blue-600 dark:text-blue-400">
						{formatToolName(toolName)}
					</span>
					{isPending && (
						<Loader2 className="size-3 animate-spin text-blue-600 dark:text-blue-400" />
					)}
					{isCompleted && (
						<CheckCircle className="size-3 text-blue-600 dark:text-blue-400" />
					)}
				</div>
				{toolArguments !== undefined && toolArguments !== null && (
					<button
						type="button"
						onClick={() => setIsExpanded(!isExpanded)}
						className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
					>
						{isExpanded ? (
							<ChevronDown className="size-3" />
						) : (
							<ChevronRight className="size-3" />
						)}
						<span>Args</span>
					</button>
				)}
			</div>

			{isExpanded && toolArguments !== undefined && toolArguments !== null && (
				<div className="mt-2 space-y-1">
					<pre className="text-xs bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto">
						<code className="text-foreground/80">
							{formatValue(toolArguments)}
						</code>
					</pre>
				</div>
			)}
		</div>
	);
});

/**
 * Tool result part component - renders tool execution result
 */
const ToolResultPart = memo(function ToolResultPart({
	result,
	error,
}: {
	result?: unknown;
	error?: unknown;
}) {
	const [isExpanded, setIsExpanded] = useState(false);
	const hasError = error !== undefined && error !== null;
	const displayValue = hasError ? error : result;

	return (
		<div
			className={cn(
				"my-2 rounded-md border p-3",
				hasError
					? "border-red-500/20 bg-red-500/5"
					: "border-emerald-500/20 bg-emerald-500/5",
			)}
		>
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					{hasError ? (
						<>
							<XCircle className="size-3 text-red-600 dark:text-red-400" />
							<span className="text-xs font-medium text-red-600 dark:text-red-400">
								Tool Error
							</span>
						</>
					) : (
						<>
							<CheckCircle className="size-3 text-emerald-600 dark:text-emerald-400" />
							<span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
								Tool Result
							</span>
						</>
					)}
				</div>
				<button
					type="button"
					onClick={() => setIsExpanded(!isExpanded)}
					className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
				>
					{isExpanded ? (
						<ChevronDown className="size-3" />
					) : (
						<ChevronRight className="size-3" />
					)}
					<span>Details</span>
				</button>
			</div>

			{isExpanded && (
				<div className="mt-2 space-y-1">
					<pre
						className={cn(
							"text-xs rounded-md p-2 overflow-x-auto max-h-64 overflow-y-auto",
							hasError
								? "bg-red-500/10 text-red-700 dark:text-red-300"
								: "bg-black/5 dark:bg-white/5 text-foreground/80",
						)}
					>
						<code>{formatValue(displayValue)}</code>
					</pre>
				</div>
			)}
		</div>
	);
});

/**
 * Main MessagePart component - routes to appropriate sub-component
 */
export const MessagePart = memo(function MessagePart({
	part,
	toolCallRenderer,
	toolResultRenderer,
}: MessagePartProps) {
	// Text content
	if (part.type === "text" && part.content) {
		return <TextPart content={part.content} />;
	}

	// Reasoning content (extended thinking)
	if (part.type === "reasoning" && part.content) {
		return <ReasoningPart content={part.content} />;
	}

	// Tool call - check for custom renderer first
	if (part.type === "tool_call" && part.tool_name) {
		// Try custom renderer if provided
		if (toolCallRenderer) {
			const customRender = toolCallRenderer(
				part.tool_name,
				part.tool_arguments,
				part.status,
			);
			if (customRender !== null) {
				return <>{customRender}</>;
			}
		}

		// Default tool call display
		return (
			<ToolCallPart
				toolName={part.tool_name}
				toolArguments={part.tool_arguments}
				status={part.status}
			/>
		);
	}

	// Tool result - check for custom renderer first
	if (part.type === "tool_result") {
		// Try custom renderer if provided
		if (toolResultRenderer && part.tool_name) {
			const customRender = toolResultRenderer(
				part.tool_name,
				part.tool_result,
				part.tool_error,
			);
			if (customRender !== null) {
				return <>{customRender}</>;
			}
		}

		// Default tool result display
		return <ToolResultPart result={part.tool_result} error={part.tool_error} />;
	}

	// Fallback for unknown part types
	return null;
});
