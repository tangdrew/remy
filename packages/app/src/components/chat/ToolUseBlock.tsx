/**
 * ToolUseBlock - Unified display for tool call + result
 *
 * Combines tool invocation and its result into a single collapsible block.
 * Shows status progression: pending → streaming → completed/error
 *
 * Structure:
 * - Header: tool icon + name + status indicator
 * - Args section (collapsible)
 * - Result section (appears when complete)
 */

import {
	CheckCircle,
	ChevronDown,
	Clock,
	Loader2,
	PanelRightOpen,
	XCircle,
} from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useResultsPanelSafe } from "./ResultsPanelContext";
import { getToolIcon } from "./tool-renderers/icons";

export interface ToolUsePart {
	type: "tool_call" | "tool_result";
	part_index: number;
	status?: string | null;
	tool_call_id?: string | null;
	tool_name?: string | null;
	tool_arguments?: unknown;
	tool_result?: unknown;
	tool_error?: unknown;
}

export interface ToolUseBlockProps {
	/** The tool call part */
	call: ToolUsePart;
	/** The tool result part (may be undefined if still pending) */
	result?: ToolUsePart;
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
 * Elapsed time indicator for long-running operations
 */
function ElapsedTime({ startTime }: { startTime: number }) {
	const [elapsed, setElapsed] = useState(0);

	useEffect(() => {
		const interval = setInterval(() => {
			setElapsed(Date.now() - startTime);
		}, 100);

		return () => clearInterval(interval);
	}, [startTime]);

	if (elapsed < 2000) return null;

	const seconds = (elapsed / 1000).toFixed(1);
	return (
		<span className="flex items-center gap-1 text-[10px] text-muted-foreground">
			<Clock className="size-3" />
			{seconds}s
		</span>
	);
}

export const ToolUseBlock = memo(function ToolUseBlock({
	call,
	result,
}: ToolUseBlockProps) {
	const [isExpanded, setIsExpanded] = useState(false);
	const userInteractedRef = useRef(false);
	const startTimeRef = useRef(Date.now());
	const resultsPanel = useResultsPanelSafe();

	const toolName = call.tool_name || "Unknown Tool";
	const args = call.tool_arguments;
	const hasResult = result !== undefined;
	const hasError =
		hasResult && result.tool_error !== undefined && result.tool_error !== null;
	const isCompleted = hasResult && !hasError;
	const isPending = !hasResult;

	// Get the appropriate icon for this tool
	const ToolIcon = getToolIcon(toolName);

	// Determine status for styling
	const status = hasError ? "error" : isCompleted ? "completed" : "pending";

	const toggleExpanded = () => {
		userInteractedRef.current = true;
		setIsExpanded(!isExpanded);
	};

	const openInPanel = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (hasResult) {
			resultsPanel?.selectResult({
				toolName,
				args,
				result: result.tool_result,
				error: result.tool_error,
			});
		}
	};

	// Border and background colors based on status
	const containerStyles = cn(
		"my-2 rounded-md border p-3 transition-colors",
		status === "error" && "border-red-500/20 bg-red-500/5",
		status === "completed" && "border-emerald-500/20 bg-emerald-500/5",
		status === "pending" && "border-blue-500/20 bg-blue-500/5",
	);

	// Text colors based on status
	const textStyles = cn(
		"text-xs font-medium",
		status === "error" && "text-red-600 dark:text-red-400",
		status === "completed" && "text-emerald-600 dark:text-emerald-400",
		status === "pending" && "text-blue-600 dark:text-blue-400",
	);

	const iconStyles = cn(
		"size-3",
		status === "error" && "text-red-600 dark:text-red-400",
		status === "completed" && "text-emerald-600 dark:text-emerald-400",
		status === "pending" && "text-blue-600 dark:text-blue-400",
	);

	return (
		<div className={containerStyles}>
			{/* Header - always visible */}
			<button
				type="button"
				onClick={toggleExpanded}
				className="w-full flex items-center justify-between hover:opacity-80 transition-opacity"
			>
				<div className="flex items-center gap-2">
					<ToolIcon className={iconStyles} />
					<span className={textStyles}>{formatToolName(toolName)}</span>

					{/* Status indicator */}
					{isPending && (
						<>
							<Loader2 className={cn(iconStyles, "animate-spin")} />
							<ElapsedTime startTime={startTimeRef.current} />
						</>
					)}
					{isCompleted && <CheckCircle className={iconStyles} />}
					{hasError && <XCircle className={iconStyles} />}
				</div>

				<div className="flex items-center gap-2">
					{/* Open in panel button (only when result exists) */}
					{hasResult && resultsPanel && (
						<button
							type="button"
							onClick={openInPanel}
							className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
							title="Open in panel"
						>
							<PanelRightOpen className="size-3 text-muted-foreground" />
						</button>
					)}

					{/* Expand/collapse chevron */}
					<div className="flex items-center gap-1">
						<ChevronDown
							className={cn(
								"size-3 text-muted-foreground transition-transform duration-200",
								!isExpanded && "-rotate-90",
							)}
						/>
						<span className="text-[10px] text-muted-foreground">
							{hasResult ? "Details" : "Args"}
						</span>
					</div>
				</div>
			</button>

			{/* Expandable content */}
			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="mt-3 space-y-3">
						{/* Arguments section */}
						{args !== undefined && args !== null && (
							<div>
								<div className="text-[10px] font-medium text-muted-foreground mb-1">
									Arguments
								</div>
								<pre className="text-xs bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto">
									<code className="text-foreground/80">
										{formatValue(args)}
									</code>
								</pre>
							</div>
						)}

						{/* Result section */}
						{hasResult && (
							<div>
								<div className="text-[10px] font-medium text-muted-foreground mb-1">
									{hasError ? "Error" : "Result"}
								</div>
								<ToolResultContent
									result={result.tool_result}
									error={result.tool_error}
								/>
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
});

/**
 * Renders the tool result content using the appropriate renderer
 */
const ToolResultContent = memo(function ToolResultContent({
	result,
	error,
}: {
	result: unknown;
	error: unknown;
}) {
	const hasError = error !== undefined && error !== null;

	// Simple formatted output for the inline view
	// Custom renderers are used in the Results Panel
	return (
		<div
			className={cn(
				"text-xs rounded-md p-2 overflow-x-auto max-h-64 overflow-y-auto",
				hasError
					? "bg-red-500/10 text-red-700 dark:text-red-300"
					: "bg-black/5 dark:bg-white/5 text-foreground/80",
			)}
		>
			<pre>
				<code>{formatValue(hasError ? error : result)}</code>
			</pre>
		</div>
	);
});
