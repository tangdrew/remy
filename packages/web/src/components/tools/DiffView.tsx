import { AlignJustify, FileCode, SplitSquareHorizontal } from "lucide-react";
import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

interface DiffViewProps {
	diff: string;
	filename?: string;
	language?: string;
}

export function DiffView({ diff, filename, language }: DiffViewProps) {
	const [viewMode, setViewMode] = useState<"unified" | "split">("unified");
	const lines = diff.split("\n");

	// Parse diff into structured format
	const parsedLines = lines.map((line, index) => ({
		content: line,
		lineNumber: index + 1,
		type: getDiffLineType(line),
	}));

	return (
		<div className="rounded-lg overflow-hidden border bg-slate-950">
			{/* Header with filename and view toggle */}
			<div className="bg-slate-900 px-3 py-2 flex items-center justify-between border-b border-slate-800">
				<div className="flex items-center gap-2">
					<FileCode className="w-4 h-4 text-slate-400" />
					{filename && (
						<span className="text-sm font-mono text-slate-300">{filename}</span>
					)}
					{language && (
						<span className="text-xs font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
							{language}
						</span>
					)}
				</div>

				<Tabs
					value={viewMode}
					onValueChange={(v) => setViewMode(v as "unified" | "split")}
					className="h-7"
				>
					<TabsList className="h-7 p-0.5">
						<TabsTrigger value="unified" className="h-6 px-2 text-xs">
							<AlignJustify className="w-3 h-3 mr-1" />
							Unified
						</TabsTrigger>
						<TabsTrigger value="split" className="h-6 px-2 text-xs">
							<SplitSquareHorizontal className="w-3 h-3 mr-1" />
							Split
						</TabsTrigger>
					</TabsList>
				</Tabs>
			</div>

			{/* Diff content */}
			<div className="overflow-auto">
				{viewMode === "unified" ? (
					<UnifiedView lines={parsedLines} />
				) : (
					<SplitView lines={parsedLines} />
				)}
			</div>
		</div>
	);
}

interface ParsedLine {
	content: string;
	lineNumber: number;
	type: "add" | "remove" | "context" | "header";
}

function UnifiedView({ lines }: { lines: ParsedLine[] }) {
	return (
		<div className="font-mono text-xs">
			{lines.map((line) => (
				<div
					key={`unified-${line.lineNumber}-${line.content.substring(0, 20)}`}
					className={cn("flex", getLineBackgroundClass(line.type))}
				>
					{/* Line number */}
					<div
						className={cn(
							"select-none px-3 py-1 text-slate-500 border-r border-slate-800 min-w-[3rem] text-right",
							line.type === "header" && "text-slate-600",
						)}
					>
						{line.type !== "header" ? line.lineNumber : ""}
					</div>

					{/* Diff indicator */}
					<div
						className={cn(
							"select-none px-2 py-1 font-bold",
							getLineIndicatorClass(line.type),
						)}
					>
						{getDiffIndicator(line.type)}
					</div>

					{/* Line content */}
					<div className="flex-1 px-2 py-1 overflow-x-auto whitespace-pre">
						{line.content.slice(1) || " "}
					</div>
				</div>
			))}
		</div>
	);
}

function SplitView({ lines }: { lines: ParsedLine[] }) {
	const leftLines: (ParsedLine | null)[] = [];
	const rightLines: (ParsedLine | null)[] = [];

	// Split into before/after columns
	for (const line of lines) {
		if (line.type === "remove") {
			leftLines.push(line);
			rightLines.push(null);
		} else if (line.type === "add") {
			leftLines.push(null);
			rightLines.push(line);
		} else {
			leftLines.push(line);
			rightLines.push(line);
		}
	}

	return (
		<div className="font-mono text-xs flex">
			{/* Left side (removed lines) */}
			<div className="flex-1 border-r border-slate-800">
				{leftLines.map((line, idx) => (
					<div
						key={`left-${idx}-${line ? line.lineNumber : "empty"}`}
						className={cn("flex", line && getLineBackgroundClass(line.type))}
					>
						{line ? (
							<>
								<div className="select-none px-2 py-1 text-slate-500 border-r border-slate-800 min-w-[3rem] text-right">
									{line.type !== "header" ? line.lineNumber : ""}
								</div>
								<div className="flex-1 px-2 py-1 overflow-x-auto whitespace-pre">
									{line.content.slice(1) || " "}
								</div>
							</>
						) : (
							<div className="w-full h-6 bg-slate-900/50" />
						)}
					</div>
				))}
			</div>

			{/* Right side (added lines) */}
			<div className="flex-1">
				{rightLines.map((line, idx) => (
					<div
						key={`right-${idx}-${line ? line.lineNumber : "empty"}`}
						className={cn("flex", line && getLineBackgroundClass(line.type))}
					>
						{line ? (
							<>
								<div className="select-none px-2 py-1 text-slate-500 border-r border-slate-800 min-w-[3rem] text-right">
									{line.type !== "header" ? line.lineNumber : ""}
								</div>
								<div className="flex-1 px-2 py-1 overflow-x-auto whitespace-pre">
									{line.content.slice(1) || " "}
								</div>
							</>
						) : (
							<div className="w-full h-6 bg-slate-900/50" />
						)}
					</div>
				))}
			</div>
		</div>
	);
}

function getDiffLineType(
	line: string,
): "add" | "remove" | "context" | "header" {
	if (line.startsWith("+")) return "add";
	if (line.startsWith("-")) return "remove";
	if (line.startsWith("@@") || line.startsWith("diff ")) return "header";
	return "context";
}

function getLineBackgroundClass(
	type: "add" | "remove" | "context" | "header",
): string {
	switch (type) {
		case "add":
			return "bg-green-900/20 hover:bg-green-900/30";
		case "remove":
			return "bg-red-900/20 hover:bg-red-900/30";
		case "header":
			return "bg-slate-800/50";
		default:
			return "hover:bg-slate-900/30";
	}
}

function getLineIndicatorClass(
	type: "add" | "remove" | "context" | "header",
): string {
	switch (type) {
		case "add":
			return "text-green-400";
		case "remove":
			return "text-red-400";
		case "header":
			return "text-slate-600";
		default:
			return "text-slate-700";
	}
}

function getDiffIndicator(
	type: "add" | "remove" | "context" | "header",
): string {
	switch (type) {
		case "add":
			return "+";
		case "remove":
			return "-";
		default:
			return " ";
	}
}
