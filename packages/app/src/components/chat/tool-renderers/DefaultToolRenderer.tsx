/**
 * DefaultToolRenderer - Fallback JSON renderer for tool calls and results
 *
 * Provides a simple collapsible display for tool arguments and results
 * when no custom renderer is available.
 */

import {
	CheckCircle,
	ChevronDown,
	Clock,
	Loader2,
	PanelRightOpen,
	Terminal,
	XCircle,
} from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useResultsPanelSafe } from "../ResultsPanelContext";
import type { ToolCallRendererProps, ToolResultRendererProps } from "./types";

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

/**
 * Default tool call renderer with UX enhancements
 */
export const DefaultToolCallRenderer = memo(function DefaultToolCallRenderer({
	toolName,
	args,
	status,
}: ToolCallRendererProps) {
	const [isExpanded, setIsExpanded] = useState(false);
	const [isCollapsing, setIsCollapsing] = useState(false);
	// Track if user has manually interacted - disables auto-collapse permanently
	const userInteractedRef = useRef(false);
	const startTimeRef = useRef(Date.now());
	const collapseTimeoutRef = useRef<number | null>(null);

	const isCompleted = status === "completed";
	const isPending = status === "pending" || status === "streaming";

	// Auto-collapse on success after 500ms (only if user hasn't manually interacted)
	useEffect(() => {
		if (isCompleted && isExpanded && !userInteractedRef.current) {
			collapseTimeoutRef.current = window.setTimeout(() => {
				setIsCollapsing(true);
				// Wait for animation to complete before actually collapsing
				setTimeout(() => {
					setIsExpanded(false);
					setIsCollapsing(false);
				}, 200);
			}, 500);
		}

		return () => {
			if (collapseTimeoutRef.current) {
				clearTimeout(collapseTimeoutRef.current);
			}
		};
	}, [isCompleted, isExpanded]);

	const toggleExpanded = () => {
		// Mark that user has manually interacted - disables auto-collapse
		userInteractedRef.current = true;
		if (collapseTimeoutRef.current) {
			clearTimeout(collapseTimeoutRef.current);
			collapseTimeoutRef.current = null;
		}
		setIsExpanded(!isExpanded);
		setIsCollapsing(false);
	};

	return (
		<div className="my-2 rounded-md border border-blue-500/20 bg-blue-500/5 p-3">
			<button
				type="button"
				onClick={toggleExpanded}
				className="w-full flex items-center justify-between hover:opacity-80 transition-opacity"
			>
				<div className="flex items-center gap-2">
					<Terminal className="size-3 text-blue-600 dark:text-blue-400" />
					<span className="text-xs font-medium text-blue-600 dark:text-blue-400">
						{formatToolName(toolName)}
					</span>
					{isPending && (
						<>
							<Loader2 className="size-3 animate-spin text-blue-600 dark:text-blue-400" />
							<ElapsedTime startTime={startTimeRef.current} />
						</>
					)}
					{isCompleted && (
						<CheckCircle className="size-3 text-blue-600 dark:text-blue-400" />
					)}
				</div>
				{args !== undefined && args !== null && (
					<div className="flex items-center gap-1">
						<ChevronDown
							className={cn(
								"size-3 text-muted-foreground transition-transform duration-200",
								!isExpanded && "rotate-chevron-collapsed",
							)}
						/>
						<span className="text-[10px] text-muted-foreground">Args</span>
					</div>
				)}
			</button>

			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded && !isCollapsing ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					{args !== undefined && args !== null && (
						<div className="mt-2 space-y-1">
							<pre className="text-xs bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto">
								<code className="text-foreground/80">{formatValue(args)}</code>
							</pre>
						</div>
					)}
				</div>
			</div>
		</div>
	);
});

/**
 * Default tool result renderer with UX enhancements
 */
export const DefaultToolResultRenderer = memo(
	function DefaultToolResultRenderer({
		toolName,
		args,
		result,
		error,
	}: ToolResultRendererProps) {
		const [isExpanded, setIsExpanded] = useState(false);
		const [isCollapsing, setIsCollapsing] = useState(false);
		// Track if user has manually interacted - disables auto-collapse permanently
		const userInteractedRef = useRef(false);
		const collapseTimeoutRef = useRef<number | null>(null);
		const resultsPanel = useResultsPanelSafe();

		const hasError = error !== undefined && error !== null;
		const displayValue = hasError ? error : result;

		const openInPanel = (e: React.MouseEvent) => {
			e.stopPropagation();
			resultsPanel?.selectResult({ toolName, args, result, error });
		};

		// Auto-collapse on success after 500ms (only if user hasn't manually interacted)
		useEffect(() => {
			if (!hasError && isExpanded && !userInteractedRef.current) {
				collapseTimeoutRef.current = window.setTimeout(() => {
					setIsCollapsing(true);
					// Wait for animation to complete before actually collapsing
					setTimeout(() => {
						setIsExpanded(false);
						setIsCollapsing(false);
					}, 200);
				}, 500);
			}

			return () => {
				if (collapseTimeoutRef.current) {
					clearTimeout(collapseTimeoutRef.current);
				}
			};
		}, [hasError, isExpanded]);

		const toggleExpanded = () => {
			// Mark that user has manually interacted - disables auto-collapse
			userInteractedRef.current = true;
			if (collapseTimeoutRef.current) {
				clearTimeout(collapseTimeoutRef.current);
				collapseTimeoutRef.current = null;
			}
			setIsExpanded(!isExpanded);
			setIsCollapsing(false);
		};

		return (
			<div
				className={cn(
					"my-2 rounded-md border p-3",
					hasError
						? "border-red-500/20 bg-red-500/5"
						: "border-emerald-500/20 bg-emerald-500/5",
				)}
			>
				<button
					type="button"
					onClick={toggleExpanded}
					className="w-full flex items-center justify-between hover:opacity-80 transition-opacity"
				>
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
					<div className="flex items-center gap-2">
						{resultsPanel && (
							<button
								type="button"
								onClick={openInPanel}
								className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
								title="Open in panel"
							>
								<PanelRightOpen className="size-3 text-muted-foreground" />
							</button>
						)}
						<div className="flex items-center gap-1">
							<ChevronDown
								className={cn(
									"size-3 text-muted-foreground transition-transform duration-200",
									!isExpanded && "rotate-chevron-collapsed",
								)}
							/>
							<span className="text-[10px] text-muted-foreground">Details</span>
						</div>
					</div>
				</button>

				<div
					className={cn(
						"grid transition-[grid-template-rows] duration-200 ease-in-out",
						isExpanded && !isCollapsing ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
					)}
				>
					<div className="overflow-hidden">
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
					</div>
				</div>
			</div>
		);
	},
);
