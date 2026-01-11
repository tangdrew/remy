/**
 * MessagePart - Renders individual message parts by type
 *
 * Handles rendering for:
 * - text: Markdown-formatted content
 * - tool_call: Tool invocation with arguments
 * - tool_result: Tool execution result or error
 * - reasoning: Extended thinking content
 */

import { Brain, CheckCircle, Loader2, Terminal, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { HabitCheckinForm } from "./habits/HabitCheckinForm";
import { Markdown } from "./Markdown";

interface MessagePartProps {
	part: {
		part_index: number;
		type: string;
		status?: string | null;
		content?: string | null;
		tool_call_id?: string | null;
		tool_name?: string | null;
		tool_arguments?: unknown;
		tool_result?: unknown;
		tool_error?: unknown;
	};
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

export function MessagePart({ part }: MessagePartProps) {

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
					<Brain className="size-3" />
					<span>Reasoning</span>
				</div>
				<div className="text-sm leading-relaxed text-foreground/80">
					<Markdown>{part.content}</Markdown>
				</div>
			</div>
		);
	}

	// Tool call
	if (part.type === "tool_call" && part.tool_name) {
		const isCompleted = part.status === "completed";
		const isPending = part.status === "pending" || part.status === "streaming";

		return (
			<div className="my-2 rounded-md border border-blue-500/20 bg-blue-500/5 p-3">
				<div className="mb-2 flex items-center gap-2">
					<Terminal className="size-3 text-blue-600 dark:text-blue-400" />
					<span className="text-xs font-medium text-blue-600 dark:text-blue-400">
						{formatToolName(part.tool_name)}
					</span>
					{isPending && (
						<Loader2 className="size-3 animate-spin text-blue-600 dark:text-blue-400" />
					)}
					{isCompleted && (
						<CheckCircle className="size-3 text-blue-600 dark:text-blue-400" />
					)}
				</div>

				{part.tool_arguments && (
					<div className="space-y-1">
						<p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
							Arguments
						</p>
						<pre className="text-xs bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto">
							<code className="text-foreground/80">
								{formatValue(part.tool_arguments)}
							</code>
						</pre>
					</div>
				)}
			</div>
		);
	}

	// Tool result - Special rendering for habit_checkin
	if (part.type === "tool_result" && part.tool_call_id) {
		// Check if this is a habit_checkin tool result by looking at the tool_name
		// We need to find the corresponding tool_call part to get the tool_name
		// For now, we'll check the result structure to identify habit_checkin results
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
	if (part.type === "tool_result") {
		const hasError = part.tool_error !== undefined && part.tool_error !== null;

		return (
			<div
				className={cn(
					"my-2 rounded-md border p-3",
					hasError
						? "border-red-500/20 bg-red-500/5"
						: "border-emerald-500/20 bg-emerald-500/5",
				)}
			>
				<div className="mb-2 flex items-center gap-2">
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

				<div className="space-y-1">
					<pre
						className={cn(
							"text-xs rounded-md p-2 overflow-x-auto max-h-64 overflow-y-auto",
							hasError
								? "bg-red-500/10 text-red-700 dark:text-red-300"
								: "bg-black/5 dark:bg-white/5 text-foreground/80",
						)}
					>
						<code>
							{hasError
								? formatValue(part.tool_error)
								: formatValue(part.tool_result)}
						</code>
					</pre>
				</div>
			</div>
		);
	}

	// Fallback for unknown part types
	return null;
}
