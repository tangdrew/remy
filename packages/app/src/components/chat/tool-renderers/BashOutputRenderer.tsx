/**
 * BashOutputRenderer - Custom renderer for mcp_bash tool results
 *
 * Displays bash command output with:
 * - ANSI color code support via ansi-to-html
 * - Prominent exit code display (green=success, red=error)
 * - Monospace font for terminal output
 * - Scrollable output for long results
 */

import AnsiToHtml from "ansi-to-html";
import { CheckCircle, Terminal, XCircle } from "lucide-react";
import { memo, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { ToolResultRendererProps } from "./types";

/**
 * Parse bash result to extract output and exit code
 */
interface BashResult {
	output?: string;
	exitCode?: number;
	error?: string;
}

function parseBashResult(result: unknown): BashResult | null {
	if (!result || typeof result !== "object") {
		return null;
	}

	const obj = result as Record<string, unknown>;

	// Check if this looks like a bash result
	if ("output" in obj || "exitCode" in obj || "exit_code" in obj) {
		return {
			output: typeof obj.output === "string" ? obj.output : undefined,
			exitCode:
				typeof obj.exitCode === "number"
					? obj.exitCode
					: typeof obj.exit_code === "number"
						? obj.exit_code
						: undefined,
			error: typeof obj.error === "string" ? obj.error : undefined,
		};
	}

	return null;
}

/**
 * BashOutputRenderer component
 */
export const BashOutputRenderer = memo(function BashOutputRenderer({
	toolName,
	result,
	error,
}: ToolResultRendererProps) {
	// Parse result first
	const bashResult = parseBashResult(result);
	const hasError = error !== undefined && error !== null;
	const exitCode = bashResult?.exitCode;
	const output = bashResult?.output || "";
	const isSuccess = exitCode === 0;

	// Convert ANSI codes to HTML - hooks must be at top level before any returns
	const converter = useMemo(
		() =>
			new AnsiToHtml({
				fg: "#D4D4D4", // Default foreground color
				bg: "#1E1E1E", // Default background color
				newline: true,
				escapeXML: true,
			}),
		[],
	);

	const htmlOutput = useMemo(() => {
		if (!output) return "";
		return converter.toHtml(output);
	}, [output, converter]);

	// Only handle mcp_bash tool
	if (toolName !== "mcp_bash") {
		return null;
	}

	// Fall back to default renderer if result doesn't match expected format
	if (!bashResult && !error) {
		return null;
	}

	return (
		<div
			className={cn(
				"my-2 rounded-md border p-3",
				hasError || !isSuccess
					? "border-red-500/20 bg-red-500/5"
					: "border-emerald-500/20 bg-emerald-500/5",
			)}
		>
			{/* Exit code header */}
			<div className="flex items-center gap-2 mb-2">
				<Terminal className="size-3 text-muted-foreground" />
				<span className="text-xs font-medium text-muted-foreground">
					Bash Output
				</span>
				{exitCode !== undefined && (
					<div className="flex items-center gap-1 ml-auto">
						{isSuccess ? (
							<>
								<CheckCircle className="size-3 text-emerald-600 dark:text-emerald-400" />
								<span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
									Exit Code: {exitCode}
								</span>
							</>
						) : (
							<>
								<XCircle className="size-3 text-red-600 dark:text-red-400" />
								<span className="text-xs font-semibold text-red-600 dark:text-red-400">
									Exit Code: {exitCode}
								</span>
							</>
						)}
					</div>
				)}
			</div>

			{/* Output content */}
			{hasError ? (
				<pre className="text-xs font-mono bg-red-500/10 text-red-700 dark:text-red-300 rounded-md p-2 overflow-x-auto max-h-[400px] overflow-y-auto">
					<code>{String(error)}</code>
				</pre>
			) : output ? (
				<div
					className="text-xs font-mono bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto max-h-[400px] overflow-y-auto"
					// biome-ignore lint/security/noDangerouslySetInnerHtml: ANSI to HTML conversion is safe with escapeXML=true
					dangerouslySetInnerHTML={{ __html: htmlOutput }}
				/>
			) : (
				<div className="text-xs text-muted-foreground italic">No output</div>
			)}

			{/* Error message if present */}
			{bashResult?.error && (
				<div className="mt-2 pt-2 border-t border-red-500/20">
					<div className="text-xs text-red-600 dark:text-red-400 font-medium mb-1">
						Error:
					</div>
					<pre className="text-xs font-mono bg-red-500/10 text-red-700 dark:text-red-300 rounded-md p-2 overflow-x-auto">
						<code>{bashResult.error}</code>
					</pre>
				</div>
			)}
		</div>
	);
});
