/**
 * DiffRenderer - Custom renderer for mcp_edit and mcp_write tools
 *
 * Shows unified diff with syntax highlighting for file edit operations.
 * Green background for additions, red for deletions.
 */

import { createTwoFilesPatch } from "diff";
import { CheckCircle, FilePen, Loader2, XCircle } from "lucide-react";
import { memo, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { ToolCallRendererProps, ToolResultRendererProps } from "./types";

/**
 * Extract file path from tool args
 */
function getFilePath(args: unknown): string {
	if (!args || typeof args !== "object") return "Unknown file";
	const argsObj = args as Record<string, unknown>;
	return typeof argsObj.filePath === "string"
		? argsObj.filePath
		: "Unknown file";
}

/**
 * Generate diff for mcp_edit operations
 */
function generateEditDiff(args: unknown): string | null {
	if (!args || typeof args !== "object") return null;
	const argsObj = args as Record<string, unknown>;

	const { filePath, oldString, newString } = argsObj;

	if (
		typeof filePath !== "string" ||
		typeof oldString !== "string" ||
		typeof newString !== "string"
	) {
		return null;
	}

	// Create a unified diff
	const patch = createTwoFilesPatch(
		filePath,
		filePath,
		oldString,
		newString,
		"before",
		"after",
		{ context: 3 },
	);

	// Remove the file headers (first 4 lines)
	const lines = patch.split("\n");
	return lines.slice(4).join("\n");
}

/**
 * Generate preview for mcp_write operations
 */
function generateWritePreview(
	args: unknown,
): { content: string; preview: string } | null {
	if (!args || typeof args !== "object") return null;
	const argsObj = args as Record<string, unknown>;

	const { content } = argsObj;

	if (typeof content !== "string") {
		return null;
	}

	// Show first 20 lines
	const lines = content.split("\n");
	const preview = lines.slice(0, 20).join("\n");
	const truncated = lines.length > 20;

	return {
		content,
		preview: truncated
			? `${preview}\n... (${lines.length - 20} more lines)`
			: preview,
	};
}

/**
 * Parse and render diff lines
 */
interface DiffLine {
	type: "add" | "remove" | "context" | "header";
	content: string;
	lineNo?: number;
}

function parseDiffLines(diff: string): DiffLine[] {
	const lines = diff.split("\n");
	const result: DiffLine[] = [];

	for (const line of lines) {
		if (line.startsWith("@@")) {
			result.push({ type: "header", content: line });
		} else if (line.startsWith("+")) {
			result.push({ type: "add", content: line.slice(1) });
		} else if (line.startsWith("-")) {
			result.push({ type: "remove", content: line.slice(1) });
		} else if (line.startsWith(" ")) {
			result.push({ type: "context", content: line.slice(1) });
		} else if (line.trim()) {
			result.push({ type: "context", content: line });
		}
	}

	return result;
}

/**
 * Render a single diff line
 */
function DiffLine({ line }: { line: DiffLine }) {
	const bgClass = {
		add: "bg-emerald-500/10",
		remove: "bg-red-500/10",
		context: "",
		header: "bg-blue-500/5 text-blue-600 dark:text-blue-400 font-medium",
	}[line.type];

	const textClass = {
		add: "text-emerald-700 dark:text-emerald-300",
		remove: "text-red-700 dark:text-red-300",
		context: "text-foreground/70",
		header: "",
	}[line.type];

	const prefix = {
		add: "+",
		remove: "-",
		context: " ",
		header: "",
	}[line.type];

	return (
		<div className={cn("font-mono text-xs px-2 py-0.5", bgClass, textClass)}>
			<span className="select-none opacity-50 mr-2">{prefix}</span>
			<span>{line.content}</span>
		</div>
	);
}

/**
 * Tool call renderer for edit/write operations
 */
export const DiffToolCallRenderer = memo(function DiffToolCallRenderer({
	toolName,
	args,
	status,
}: ToolCallRendererProps) {
	const filePath = getFilePath(args);
	const isEdit = toolName === "mcp_edit";
	const isWrite = toolName === "mcp_write";

	const isPending = status === "pending" || status === "streaming";
	const isCompleted = status === "completed";

	const diffContent = useMemo(() => {
		if (isEdit) {
			return generateEditDiff(args);
		}
		if (isWrite) {
			return generateWritePreview(args);
		}
		return null;
	}, [isEdit, isWrite, args]);

	const diffLines = useMemo(() => {
		if (isEdit && typeof diffContent === "string") {
			return parseDiffLines(diffContent);
		}
		return [];
	}, [isEdit, diffContent]);

	return (
		<div className="my-2 rounded-md border border-purple-500/20 bg-purple-500/5 overflow-hidden">
			{/* Header */}
			<div className="flex items-center justify-between p-3 border-b border-purple-500/10">
				<div className="flex items-center gap-2">
					<FilePen className="size-3 text-purple-600 dark:text-purple-400" />
					<span className="text-xs font-medium text-purple-600 dark:text-purple-400">
						{isEdit ? "Edit File" : "Write File"}
					</span>
					{isPending && (
						<Loader2 className="size-3 animate-spin text-purple-600 dark:text-purple-400" />
					)}
					{isCompleted && (
						<CheckCircle className="size-3 text-purple-600 dark:text-purple-400" />
					)}
				</div>
				<div className="text-[10px] text-muted-foreground font-mono truncate max-w-xs">
					{filePath}
				</div>
			</div>

			{/* Diff content */}
			{isEdit && diffLines.length > 0 && (
				<div className="max-h-96 overflow-y-auto bg-black/5 dark:bg-white/5">
					{diffLines.map((line, idx) => (
						<DiffLine
							key={`${line.type}-${idx}-${line.content.slice(0, 20)}`}
							line={line}
						/>
					))}
				</div>
			)}

			{/* Write preview */}
			{isWrite && diffContent && typeof diffContent === "object" && (
				<div className="max-h-96 overflow-y-auto bg-black/5 dark:bg-white/5 p-2">
					<pre className="font-mono text-xs text-foreground/70">
						{diffContent.preview}
					</pre>
				</div>
			)}
		</div>
	);
});

/**
 * Tool result renderer for edit/write operations
 */
export const DiffToolResultRenderer = memo(function DiffToolResultRenderer({
	toolName,
	result,
	error,
}: ToolResultRendererProps) {
	const hasError = error !== undefined && error !== null;

	// Extract file path from result if available
	let filePath = "File";
	if (result && typeof result === "object") {
		const resultObj = result as Record<string, unknown>;
		if (typeof resultObj.filePath === "string") {
			filePath = resultObj.filePath;
		}
	}

	const isEdit = toolName === "mcp_edit";

	if (hasError) {
		return (
			<div className="my-2 rounded-md border border-red-500/20 bg-red-500/5 p-3">
				<div className="flex items-center gap-2">
					<XCircle className="size-3 text-red-600 dark:text-red-400" />
					<span className="text-xs font-medium text-red-600 dark:text-red-400">
						{isEdit ? "Edit" : "Write"} Failed
					</span>
				</div>
				<pre className="mt-2 text-xs bg-red-500/10 text-red-700 dark:text-red-300 rounded-md p-2 overflow-x-auto">
					{typeof error === "string" ? error : JSON.stringify(error, null, 2)}
				</pre>
			</div>
		);
	}

	return (
		<div className="my-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-3">
			<div className="flex items-center gap-2">
				<CheckCircle className="size-3 text-emerald-600 dark:text-emerald-400" />
				<span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
					{isEdit ? "Edit" : "Write"} Complete
				</span>
				<span className="text-[10px] text-muted-foreground font-mono">
					{filePath}
				</span>
			</div>
		</div>
	);
});
