/**
 * FileReadRenderer - Specialized renderer for mcp_read tool results
 *
 * Features:
 * - Syntax highlighting via Shiki
 * - Line numbers
 * - File path header with icon
 * - Large file handling (show more button)
 * - Language detection from file extension
 */

import { ChevronDown, FileText } from "lucide-react";
import { memo, useEffect, useMemo, useState } from "react";
import { createHighlighter, type Highlighter } from "shiki";
import { cn } from "@/lib/utils";
import type { ToolResultRendererProps } from "./types";

/**
 * Parse file content from tool result
 * Result format: { file: string } or string with line numbers
 */
function parseFileContent(result: unknown): {
	content: string;
	lines: string[];
} {
	let content = "";

	if (typeof result === "string") {
		content = result;
	} else if (
		typeof result === "object" &&
		result !== null &&
		"file" in result
	) {
		content = String(result.file);
	}

	const lines = content.split("\n");
	return { content, lines };
}

/**
 * Detect language from file extension
 */
function detectLanguage(filePath: string): string {
	const ext = filePath.split(".").pop()?.toLowerCase() || "";

	const languageMap: Record<string, string> = {
		ts: "typescript",
		tsx: "tsx",
		js: "javascript",
		jsx: "jsx",
		json: "json",
		md: "markdown",
		css: "css",
		scss: "scss",
		html: "html",
		xml: "xml",
		yaml: "yaml",
		yml: "yaml",
		toml: "toml",
		sh: "bash",
		bash: "bash",
		zsh: "bash",
		py: "python",
		rb: "ruby",
		go: "go",
		rs: "rust",
		c: "c",
		cpp: "cpp",
		h: "c",
		hpp: "cpp",
		java: "java",
		php: "php",
		swift: "swift",
		kt: "kotlin",
		sql: "sql",
		graphql: "graphql",
		vue: "vue",
		svelte: "svelte",
	};

	return languageMap[ext] || "text";
}

/**
 * Shared highlighter instance (created once, reused)
 */
let highlighterPromise: Promise<Highlighter> | null = null;

function getSharedHighlighter(): Promise<Highlighter> {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighter({
			themes: ["github-dark", "github-light"],
			langs: [
				"typescript",
				"tsx",
				"javascript",
				"jsx",
				"json",
				"markdown",
				"css",
				"scss",
				"html",
				"yaml",
				"bash",
				"python",
				"ruby",
				"go",
				"rust",
				"c",
				"cpp",
				"java",
				"php",
				"swift",
				"kotlin",
				"sql",
				"graphql",
				"vue",
				"svelte",
				"text",
			],
		});
	}
	return highlighterPromise;
}

/**
 * Extract file path from tool args or result metadata
 */
function getFilePath(args: unknown, result: unknown): string {
	// First try args
	if (
		typeof args === "object" &&
		args !== null &&
		"filePath" in args &&
		typeof args.filePath === "string"
	) {
		return args.filePath;
	}

	// Then try result metadata (some tools include metadata)
	if (
		typeof result === "object" &&
		result !== null &&
		"filePath" in result &&
		typeof result.filePath === "string"
	) {
		return result.filePath;
	}

	return "Unknown file";
}

/**
 * Strip line number prefix from mcp_read output
 * Format: "00001| content"
 */
function stripLineNumbers(line: string): string {
	const match = line.match(/^\s*\d+\|\s?(.*)$/);
	return match ? match[1] : line;
}

const MAX_INITIAL_LINES = 50;

/**
 * FileReadRenderer component
 */
export const FileReadRenderer = memo(function FileReadRenderer({
	result,
	error,
}: ToolResultRendererProps & { args?: unknown }) {
	const [isExpanded, setIsExpanded] = useState(true);
	const [showAll, setShowAll] = useState(false);
	const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null);
	const [isHighlighting, setIsHighlighting] = useState(false);

	// Get file path from context (we need to pass args through)
	// For now, we'll extract it from the result if available
	const filePath = useMemo(() => {
		// Try to infer from result metadata or default
		return "file.txt"; // Placeholder - will be overridden by parent
	}, []);

	const hasError = error !== undefined && error !== null;
	const { lines } = useMemo(
		() => parseFileContent(hasError ? error : result),
		[result, error, hasError],
	);

	const displayLines = useMemo(() => lines.map(stripLineNumbers), [lines]);

	const visibleLines = showAll
		? displayLines
		: displayLines.slice(0, MAX_INITIAL_LINES);
	const hasMore = displayLines.length > MAX_INITIAL_LINES;

	const language = useMemo(() => detectLanguage(filePath), [filePath]);

	// Syntax highlighting
	useEffect(() => {
		if (hasError) return;

		let cancelled = false;
		setIsHighlighting(true);

		getSharedHighlighter()
			.then((highlighter) => {
				if (cancelled) return;

				const code = visibleLines.join("\n");
				const html = highlighter.codeToHtml(code, {
					lang: language,
					themes: {
						light: "github-light",
						dark: "github-dark",
					},
				});

				if (!cancelled) {
					setHighlightedHtml(html);
					setIsHighlighting(false);
				}
			})
			.catch((err) => {
				if (!cancelled) {
					console.error("Shiki highlighting failed:", err);
					setHighlightedHtml(null);
					setIsHighlighting(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [visibleLines, language, hasError]);

	if (hasError) {
		// Fall back to simple error display
		return (
			<div className="my-2 rounded-md border border-red-500/20 bg-red-500/5 p-3">
				<div className="flex items-center gap-2">
					<FileText className="size-3 text-red-600 dark:text-red-400" />
					<span className="text-xs font-medium text-red-600 dark:text-red-400">
						File Read Error
					</span>
				</div>
				<pre className="mt-2 text-xs bg-red-500/10 rounded-md p-2 overflow-x-auto text-red-700 dark:text-red-300">
					<code>{String(error)}</code>
				</pre>
			</div>
		);
	}

	return (
		<div className="my-2 rounded-md border border-blue-500/20 bg-blue-500/5 overflow-hidden">
			{/* Header */}
			<button
				type="button"
				onClick={() => setIsExpanded(!isExpanded)}
				className="w-full flex items-center justify-between p-3 hover:bg-blue-500/10 transition-colors"
			>
				<div className="flex items-center gap-2">
					<FileText className="size-3 text-blue-600 dark:text-blue-400" />
					<span className="text-xs font-medium text-blue-600 dark:text-blue-400">
						{filePath}
					</span>
					<span className="text-[10px] text-muted-foreground">
						{displayLines.length} lines
					</span>
				</div>
				<ChevronDown
					className={cn(
						"size-3 text-muted-foreground transition-transform duration-200",
						!isExpanded && "rotate-chevron-collapsed",
					)}
				/>
			</button>

			{/* Content */}
			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="border-t border-blue-500/20">
						{isHighlighting ? (
							<div className="p-4 text-xs text-muted-foreground">
								Highlighting code...
							</div>
						) : highlightedHtml ? (
							<div
								className="file-read-syntax-highlight overflow-x-auto text-xs [&_pre]:!bg-transparent [&_pre]:!m-0 [&_pre]:!p-3 [&_code]:!bg-transparent"
								// biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki-generated HTML is safe
								dangerouslySetInnerHTML={{ __html: highlightedHtml }}
							/>
						) : (
							<pre className="p-3 text-xs overflow-x-auto bg-black/5 dark:bg-white/5">
								<code>{visibleLines.join("\n")}</code>
							</pre>
						)}

						{/* Show More Button */}
						{hasMore && !showAll && (
							<div className="border-t border-blue-500/20 p-2 flex justify-center">
								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										setShowAll(true);
									}}
									className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
								>
									Show {displayLines.length - MAX_INITIAL_LINES} more lines
								</button>
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
});

/**
 * Enhanced version that accepts args to extract filePath
 */
export const FileReadResultRenderer = memo(function FileReadResultRenderer(
	props: ToolResultRendererProps,
) {
	// Extract file path from args or result
	const filePath = getFilePath(props.args, props.result);

	// Inject filePath into the component
	return <FileReadRendererInternal {...props} filePath={filePath} />;
});

/**
 * Internal component with filePath prop
 */
const FileReadRendererInternal = memo(function FileReadRendererInternal({
	result,
	error,
	filePath,
}: ToolResultRendererProps & { filePath: string }) {
	const [isExpanded, setIsExpanded] = useState(true);
	const [showAll, setShowAll] = useState(false);
	const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null);
	const [isHighlighting, setIsHighlighting] = useState(false);

	const hasError = error !== undefined && error !== null;
	const { lines } = useMemo(
		() => parseFileContent(hasError ? error : result),
		[result, error, hasError],
	);

	const displayLines = useMemo(() => lines.map(stripLineNumbers), [lines]);

	const visibleLines = showAll
		? displayLines
		: displayLines.slice(0, MAX_INITIAL_LINES);
	const hasMore = displayLines.length > MAX_INITIAL_LINES;

	const language = useMemo(() => detectLanguage(filePath), [filePath]);

	// Syntax highlighting
	useEffect(() => {
		if (hasError) return;

		let cancelled = false;
		setIsHighlighting(true);

		getSharedHighlighter()
			.then((highlighter) => {
				if (cancelled) return;

				const code = visibleLines.join("\n");
				const html = highlighter.codeToHtml(code, {
					lang: language,
					themes: {
						light: "github-light",
						dark: "github-dark",
					},
				});

				if (!cancelled) {
					setHighlightedHtml(html);
					setIsHighlighting(false);
				}
			})
			.catch((err) => {
				if (!cancelled) {
					console.error("Shiki highlighting failed:", err);
					setHighlightedHtml(null);
					setIsHighlighting(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [visibleLines, language, hasError]);

	if (hasError) {
		return (
			<div className="my-2 rounded-md border border-red-500/20 bg-red-500/5 p-3">
				<div className="flex items-center gap-2">
					<FileText className="size-3 text-red-600 dark:text-red-400" />
					<span className="text-xs font-medium text-red-600 dark:text-red-400">
						File Read Error
					</span>
				</div>
				<pre className="mt-2 text-xs bg-red-500/10 rounded-md p-2 overflow-x-auto text-red-700 dark:text-red-300">
					<code>{String(error)}</code>
				</pre>
			</div>
		);
	}

	return (
		<div className="my-2 rounded-md border border-blue-500/20 bg-blue-500/5 overflow-hidden">
			{/* Header */}
			<button
				type="button"
				onClick={() => setIsExpanded(!isExpanded)}
				className="w-full flex items-center justify-between p-3 hover:bg-blue-500/10 transition-colors"
			>
				<div className="flex items-center gap-2">
					<FileText className="size-3 text-blue-600 dark:text-blue-400" />
					<span className="text-xs font-medium text-blue-600 dark:text-blue-400 truncate max-w-md">
						{filePath}
					</span>
					<span className="text-[10px] text-muted-foreground">
						{displayLines.length} lines
					</span>
				</div>
				<ChevronDown
					className={cn(
						"size-3 text-muted-foreground transition-transform duration-200",
						!isExpanded && "rotate-chevron-collapsed",
					)}
				/>
			</button>

			{/* Content */}
			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-200 ease-in-out",
					isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="border-t border-blue-500/20">
						{isHighlighting ? (
							<div className="p-4 text-xs text-muted-foreground">
								Highlighting code...
							</div>
						) : highlightedHtml ? (
							<div
								className="file-read-syntax-highlight overflow-x-auto text-xs [&_pre]:!bg-transparent [&_pre]:!m-0 [&_pre]:!p-3 [&_code]:!bg-transparent"
								// biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki-generated HTML is safe
								dangerouslySetInnerHTML={{ __html: highlightedHtml }}
							/>
						) : (
							<pre className="p-3 text-xs overflow-x-auto bg-black/5 dark:bg-white/5">
								<code>{visibleLines.join("\n")}</code>
							</pre>
						)}

						{/* Show More Button */}
						{hasMore && !showAll && (
							<div className="border-t border-blue-500/20 p-2 flex justify-center">
								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										setShowAll(true);
									}}
									className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
								>
									Show {displayLines.length - MAX_INITIAL_LINES} more lines
								</button>
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
});
