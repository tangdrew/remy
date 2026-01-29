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

import { Brain, ChevronDown } from "lucide-react";
import { memo, useState } from "react";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { getToolCallRenderer, getToolResultRenderer } from "./tool-renderers";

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
 * Reasoning part component - renders extended thinking (collapsed by default)
 */
const ReasoningPart = memo(function ReasoningPart({
	content,
}: {
	content: string;
}) {
	const [isExpanded, setIsExpanded] = useState(false);

	return (
		<div className="my-2 rounded-md border border-purple-500/20 bg-purple-500/5 p-3">
			<button
				type="button"
				onClick={() => setIsExpanded(!isExpanded)}
				className="w-full flex items-center justify-between hover:opacity-80 transition-opacity"
			>
				<div className="flex items-center gap-2 text-xs font-medium text-purple-600 dark:text-purple-400">
					<Brain className="size-3" />
					<span>Reasoning</span>
				</div>
				<ChevronDown
					className={cn(
						"size-3 text-purple-600 dark:text-purple-400 transition-transform duration-200",
						!isExpanded && "-rotate-90",
					)}
				/>
			</button>
			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="mt-2 text-sm leading-relaxed text-foreground/80">
						<Markdown>{content}</Markdown>
					</div>
				</div>
			</div>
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

	// Tool call - check for custom renderer first, then registry
	if (part.type === "tool_call" && part.tool_name) {
		// Try custom renderer prop if provided (for backward compatibility)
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

		// Use registry to get renderer (default or custom)
		const ToolRenderer = getToolCallRenderer(part.tool_name);
		return (
			<ToolRenderer
				toolName={part.tool_name}
				args={part.tool_arguments}
				status={part.status}
				toolCallId={part.tool_call_id}
			/>
		);
	}

	// Tool result - check for custom renderer first, then registry
	if (part.type === "tool_result") {
		// Try custom renderer prop if provided (for backward compatibility)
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

		// Use registry to get renderer (default or custom)
		const ToolRenderer = getToolResultRenderer(part.tool_name || "");
		return (
			<ToolRenderer
				toolName={part.tool_name || ""}
				result={part.tool_result}
				error={part.tool_error}
				toolCallId={part.tool_call_id}
				args={part.tool_arguments}
			/>
		);
	}

	// Fallback for unknown part types
	return null;
});
