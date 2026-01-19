/**
 * DefaultToolRenderer - Fallback JSON renderer for tool calls and results
 *
 * Provides a simple collapsible display for tool arguments and results
 * when no custom renderer is available.
 */

import {
	CheckCircle2,
	ChevronDown,
	Clock,
	Code2,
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
	if (typeof value === "string") {
		return value;
	}
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}

/**
 * Simple key-value renderer for arguments
 */
function KeyValueList({ data }: { data: Record<string, unknown> }) {
	if (!data || typeof data !== "object") {
		return <code className="text-xs text-muted-foreground">{String(data)}</code>;
	}

	return (
		<div className="space-y-1.5">
			{Object.entries(data).map(([key, value]) => (
				<div key={key} className="flex flex-col gap-1 sm:flex-row sm:gap-4 sm:items-start">
					<span className="shrink-0 text-xs font-medium text-muted-foreground min-w-[80px]">
						{key}
					</span>
					<div className="min-w-0 flex-1">
						{typeof value === "object" && value !== null ? (
							<pre className="text-xs bg-muted/50 rounded-md p-2 overflow-x-auto">
								<code className="text-foreground/80">{formatValue(value)}</code>
							</pre>
						) : (
							<span className="text-xs font-mono text-foreground/90 break-words whitespace-pre-wrap">
								{String(value)}
							</span>
						)}
					</div>
				</div>
			))}
		</div>
	);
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

	if (elapsed < 1000) return null;

	const seconds = (elapsed / 1000).toFixed(1);
	return (
		<span className="flex items-center gap-1 text-[10px] text-muted-foreground font-mono">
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

	// Auto-collapse on success after 1500ms (only if user hasn't manually interacted)
	// Increased time slightly to allow user to see it completed
	useEffect(() => {
		if (isCompleted && isExpanded && !userInteractedRef.current) {
			collapseTimeoutRef.current = window.setTimeout(() => {
				setIsCollapsing(true);
				// Wait for animation to complete before actually collapsing
				setTimeout(() => {
					setIsExpanded(false);
					setIsCollapsing(false);
				}, 200);
			}, 1500);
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

	const hasArgs = args !== undefined && args !== null;

	return (
		<div className="group my-2 rounded-lg border border-border/50 bg-card/50 overflow-hidden shadow-sm transition-all hover:border-border/80">
			<button
				type="button"
				onClick={hasArgs ? toggleExpanded : undefined}
				className={cn(
					"w-full flex items-center justify-between px-3 py-2.5 transition-colors",
					hasArgs ? "hover:bg-muted/30 cursor-pointer" : "cursor-default"
				)}
			>
				<div className="flex items-center gap-3">
					<div
						className={cn(
							"flex items-center justify-center size-7 rounded-md border shadow-sm transition-colors",
							isPending
								? "bg-background border-border text-foreground"
								: "bg-primary/5 border-primary/20 text-primary"
						)}
					>
						{isPending ? (
							<Loader2 className="size-3.5 animate-spin text-muted-foreground" />
						) : (
							<Terminal className="size-3.5" />
						)}
					</div>
					
					<div className="flex flex-col items-start gap-0.5">
						<span className="text-sm font-medium leading-none text-foreground/90">
							{formatToolName(toolName)}
						</span>
						<div className="flex items-center gap-2">
							<span className="text-[10px] text-muted-foreground font-mono">
								{isPending ? "Running..." : "Completed"}
							</span>
							{isPending && <ElapsedTime startTime={startTimeRef.current} />}
						</div>
					</div>
				</div>

				<div className="flex items-center gap-2">
					{hasArgs && (
						<div 
							className={cn(
								"flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/30 border border-transparent transition-all",
								isExpanded ? "bg-muted border-border/50" : "group-hover:bg-muted/50"
							)}
						>
							<span className="text-[10px] font-medium text-muted-foreground">Args</span>
							<ChevronDown
								className={cn(
									"size-3 text-muted-foreground transition-transform duration-200",
									!isExpanded && "rotate-chevron-collapsed",
								)}
							/>
						</div>
					)}
					{isCompleted && (
						<CheckCircle2 className="size-4 text-emerald-500/80" />
					)}
				</div>
			</button>

			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded && !isCollapsing ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					{hasArgs && (
						<div className="px-3 pb-3 pt-1 border-t border-border/50 bg-muted/10">
							<div className="mt-2">
								{typeof args === "object" ? (
									<KeyValueList data={args as Record<string, unknown>} />
								) : (
									<pre className="text-xs bg-muted/50 rounded-md p-2 overflow-x-auto">
										<code className="text-foreground/80">{formatValue(args)}</code>
									</pre>
								)}
							</div>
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

		// Auto-collapse on success after 1500ms (only if user hasn't manually interacted)
		useEffect(() => {
			if (!hasError && isExpanded && !userInteractedRef.current) {
				collapseTimeoutRef.current = window.setTimeout(() => {
					setIsCollapsing(true);
					// Wait for animation to complete before actually collapsing
					setTimeout(() => {
						setIsExpanded(false);
						setIsCollapsing(false);
					}, 200);
				}, 1500);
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
					"my-2 rounded-lg border shadow-sm overflow-hidden",
					hasError
						? "border-red-500/30 bg-red-500/5"
						: "border-border/50 bg-card/50"
				)}
			>
				<button
					type="button"
					onClick={toggleExpanded}
					className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-muted/30 transition-colors"
				>
					<div className="flex items-center gap-3">
						<div
							className={cn(
								"flex items-center justify-center size-7 rounded-md border shadow-sm",
								hasError
									? "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
									: "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
							)}
						>
							{hasError ? (
								<XCircle className="size-3.5" />
							) : (
								<CheckCircle2 className="size-3.5" />
							)}
						</div>

						<div className="flex flex-col items-start gap-0.5">
							<span className={cn(
								"text-sm font-medium leading-none",
								hasError ? "text-red-600 dark:text-red-400" : "text-foreground/90"
							)}>
								{hasError ? "Tool Error" : "Tool Result"}
							</span>
							<span className="text-[10px] text-muted-foreground font-mono">
								{hasError ? "Failed" : "Success"}
							</span>
						</div>
					</div>

					<div className="flex items-center gap-2">
						{resultsPanel && (
							<div
								role="button"
								tabIndex={0}
								onClick={openInPanel}
								onKeyDown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										openInPanel(e as any);
									}
								}}
								className="p-1.5 rounded-md hover:bg-muted text-muted-foreground transition-colors"
								title="Open in panel"
							>
								<PanelRightOpen className="size-3.5" />
							</div>
						)}
						<div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/30 border border-transparent group-hover:bg-muted/50 transition-colors">
							<span className="text-[10px] font-medium text-muted-foreground">Details</span>
							<ChevronDown
								className={cn(
									"size-3 text-muted-foreground transition-transform duration-200",
									!isExpanded && "rotate-chevron-collapsed",
								)}
							/>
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
						<div className="px-3 pb-3 pt-1 border-t border-border/50 bg-muted/10">
							<div className="mt-2">
								<pre
									className={cn(
										"text-xs rounded-md p-3 overflow-x-auto max-h-64 overflow-y-auto font-mono",
										hasError
											? "bg-red-500/10 text-red-700 dark:text-red-300"
											: "bg-muted/50 text-foreground/80"
									)}
								>
									<code>{formatValue(displayValue)}</code>
								</pre>
							</div>
						</div>
					</div>
				</div>
			</div>
		);
	},
);
