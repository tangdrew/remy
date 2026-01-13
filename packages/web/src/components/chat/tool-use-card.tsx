/**
 * ToolUseCard - Display tool execution with expand/collapse
 * Shows tool name, arguments, result/error with blue left border
 * Based on design spec: blue border-left, expand/collapse functionality
 */

import {
	CheckCircle,
	ChevronDown,
	ChevronRight,
	Loader2,
	Terminal,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

interface ToolUseCardProps {
	toolName: string;
	status?: string | null;
	arguments?: unknown;
	result?: unknown;
	error?: unknown;
	className?: string;
}

/**
 * Format tool name for display (snake_case -> Title Case)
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
 * ToolUseCard - Display tool execution with collapsible details
 *
 * Simple interface: Pass tool name, status, and data
 * Deep implementation: Formatting, expand/collapse, status indicators
 */
export function ToolUseCard({
	toolName,
	status,
	arguments: args,
	result,
	error,
	className,
}: ToolUseCardProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	const isCompleted = status === "completed";
	const isPending = status === "pending" || status === "streaming";
	const hasError = error !== undefined && error !== null;
	const hasResult = result !== undefined && result !== null;
	const hasDetails = args || hasResult || hasError;

	return (
		<div
			className={cn(
				"my-2 rounded-md border-l-4 bg-blue-500/5 p-3",
				hasError
					? "border-l-red-500 border-r border-t border-b border-red-500/20"
					: "border-l-blue-500 border-r border-t border-b border-blue-500/20",
				className,
			)}
		>
			{/* Header */}
			<button
				type="button"
				onClick={() => hasDetails && setIsExpanded(!isExpanded)}
				className={cn(
					"flex w-full items-center gap-2",
					hasDetails && "cursor-pointer hover:opacity-80",
					!hasDetails && "cursor-default",
				)}
			>
				{hasDetails &&
					(isExpanded ? (
						<ChevronDown className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
					) : (
						<ChevronRight className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
					))}
				<Terminal
					className={cn(
						"size-3.5 shrink-0",
						hasError
							? "text-red-600 dark:text-red-400"
							: "text-blue-600 dark:text-blue-400",
					)}
				/>
				<span
					className={cn(
						"text-xs font-medium",
						hasError
							? "text-red-600 dark:text-red-400"
							: "text-blue-600 dark:text-blue-400",
					)}
				>
					{formatToolName(toolName)}
				</span>
				{isPending && (
					<Loader2
						className={cn(
							"size-3.5 animate-spin",
							hasError
								? "text-red-600 dark:text-red-400"
								: "text-blue-600 dark:text-blue-400",
						)}
					/>
				)}
				{isCompleted && !hasError && (
					<CheckCircle className="size-3.5 text-blue-600 dark:text-blue-400" />
				)}
				{hasError && <XCircle className="size-3.5 text-red-600 dark:text-red-400" />}
			</button>

			{/* Expandable content */}
			{isExpanded && hasDetails && (
				<div className="mt-3 space-y-3 pl-5">
					{/* Arguments */}
					{args && (
						<div className="space-y-1">
							<p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
								Arguments
							</p>
							<pre className="overflow-x-auto rounded-md bg-black/5 p-2 text-xs dark:bg-white/5">
								<code className="text-foreground/80">{formatValue(args)}</code>
							</pre>
						</div>
					)}

					{/* Result or Error */}
					{(hasResult || hasError) && (
						<div className="space-y-1">
							<p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
								{hasError ? "Error" : "Result"}
							</p>
							<pre
								className={cn(
									"max-h-64 overflow-auto rounded-md p-2 text-xs",
									hasError
										? "bg-red-500/10 text-red-700 dark:text-red-300"
										: "bg-black/5 text-foreground/80 dark:bg-white/5",
								)}
							>
								<code>
									{String(hasError ? formatValue(error) : formatValue(result))}
								</code>
							</pre>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
