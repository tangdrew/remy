/**
 * GrepResultRenderer - Custom renderer for mcp_grep tool results
 *
 * Parses grep output (file:line:content format) and displays with:
 * - Results grouped by file
 * - Collapsible file sections
 * - Syntax highlighting of matched terms
 * - Line numbers
 */

import { CheckCircle, ChevronDown, FileSearch } from "lucide-react";
import { memo, useState } from "react";
import { cn } from "@/lib/utils";
import type { ToolResultRendererProps } from "./types";

/**
 * Parsed grep match
 */
interface GrepMatch {
	file: string;
	line: number;
	content: string;
}

/**
 * Parse grep output into structured format
 * Expected format: "file:line:content" per line
 */
function parseGrepOutput(output: string): Map<string, GrepMatch[]> {
	const lines = output.split("\n").filter((line) => line.trim());
	const matchesByFile = new Map<string, GrepMatch[]>();

	for (const line of lines) {
		// Match format: file:line:content
		const match = line.match(/^([^:]+):(\d+):(.*)$/);
		if (!match) continue;

		const [, file, lineNum, content] = match;
		const grepMatch: GrepMatch = {
			file,
			line: parseInt(lineNum, 10),
			content,
		};

		const existing = matchesByFile.get(file) || [];
		existing.push(grepMatch);
		matchesByFile.set(file, existing);
	}

	return matchesByFile;
}

/**
 * Highlight matched pattern in content
 */
function highlightMatch(content: string, pattern: string): React.ReactNode {
	try {
		// Create regex from pattern (case-insensitive by default)
		const regex = new RegExp(`(${pattern})`, "gi");
		const parts = content.split(regex);

		return parts.map((part, i) => {
			// Check if this part matches the pattern
			if (regex.test(part)) {
				regex.lastIndex = 0; // Reset regex state
				return (
					<span
						key={`match-${i}-${part.slice(0, 10)}`}
						className="bg-yellow-300/50 dark:bg-yellow-600/30 px-0.5 rounded"
					>
						{part}
					</span>
				);
			}
			return <span key={`text-${i}-${part.slice(0, 10)}`}>{part}</span>;
		});
	} catch {
		// If regex fails, return plain content
		return content;
	}
}

/**
 * File section component with collapsible matches
 */
function FileSection({
	file,
	matches,
	pattern,
}: {
	file: string;
	matches: GrepMatch[];
	pattern: string;
}) {
	const [isExpanded, setIsExpanded] = useState(true);

	return (
		<div className="border-b border-border/50 last:border-b-0">
			<button
				type="button"
				onClick={() => setIsExpanded(!isExpanded)}
				className="w-full flex items-center justify-between p-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
			>
				<div className="flex items-center gap-2">
					<ChevronDown
						className={cn(
							"size-3 text-muted-foreground transition-transform duration-200",
							!isExpanded && "rotate-chevron-collapsed",
						)}
					/>
					<span className="text-xs font-medium text-foreground/90">{file}</span>
					<span className="text-[10px] text-muted-foreground">
						{matches.length} {matches.length === 1 ? "match" : "matches"}
					</span>
				</div>
			</button>

			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="space-y-0.5 pb-2 px-2">
						{matches.map((match) => (
							<div
								key={`${match.file}-${match.line}`}
								className="flex gap-2 text-xs font-mono bg-black/5 dark:bg-white/5 rounded px-2 py-1"
							>
								<span className="text-muted-foreground min-w-[3ch] text-right">
									{match.line}
								</span>
								<span className="text-foreground/80">
									{highlightMatch(match.content, pattern)}
								</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

/**
 * Grep result renderer
 */
export const GrepResultRenderer = memo(function GrepResultRenderer({
	result,
	error,
}: ToolResultRendererProps) {
	const [isExpanded, setIsExpanded] = useState(true);

	// Handle errors
	if (error) {
		return null; // Let default renderer handle errors
	}

	// Parse result
	let output = "";
	let pattern = "";

	// Extract output from result
	if (typeof result === "string") {
		output = result;
	} else if (result && typeof result === "object" && "output" in result) {
		output = String(result.output || "");
	}

	// Try to get pattern from result args (stored in toolName context)
	// Note: We'll need to pass this separately or extract from context
	// For now, we'll try to extract from the result object
	if (result && typeof result === "object" && "pattern" in result) {
		pattern = String(result.pattern || "");
	}

	// Parse matches
	const matchesByFile = parseGrepOutput(output);
	const totalMatches = Array.from(matchesByFile.values()).reduce(
		(sum, matches) => sum + matches.length,
		0,
	);

	// No matches found
	if (matchesByFile.size === 0) {
		return (
			<div className="my-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3">
				<div className="flex items-center gap-2">
					<CheckCircle className="size-3 text-emerald-600 dark:text-emerald-400" />
					<span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
						No matches found
					</span>
				</div>
			</div>
		);
	}

	return (
		<div className="my-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 overflow-hidden">
			<button
				type="button"
				onClick={() => setIsExpanded(!isExpanded)}
				className="w-full flex items-center justify-between p-3 hover:opacity-80 transition-opacity"
			>
				<div className="flex items-center gap-2">
					<FileSearch className="size-3 text-emerald-600 dark:text-emerald-400" />
					<span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
						Found {totalMatches} {totalMatches === 1 ? "match" : "matches"} in{" "}
						{matchesByFile.size} {matchesByFile.size === 1 ? "file" : "files"}
					</span>
				</div>
				<ChevronDown
					className={cn(
						"size-3 text-muted-foreground transition-transform duration-200",
						!isExpanded && "rotate-chevron-collapsed",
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
					<div className="border-t border-border/50">
						{Array.from(matchesByFile.entries()).map(([file, matches]) => (
							<FileSection
								key={file}
								file={file}
								matches={matches}
								pattern={pattern}
							/>
						))}
					</div>
				</div>
			</div>
		</div>
	);
});
