/**
 * Results Panel Component
 *
 * Dedicated right-side panel for viewing tool execution results.
 * Similar to Claude's artifact/results panel.
 *
 * Features:
 * - Fixed ~400px width with full height
 * - Uses tool renderer registry for specialized display
 * - Pin/close controls in header
 * - Scrollable content area
 */

import { Pin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useResultsPanel } from "./ResultsPanelContext";
import { getToolIcon, getToolResultRenderer } from "./tool-renderers";

export function ResultsPanel() {
	const { selectedResult, isPinned, isOpen, pinPanel, unpinPanel, closePanel } =
		useResultsPanel();

	// Don't render if panel is closed
	if (!isOpen || !selectedResult) {
		return null;
	}

	const { toolName, args, result, error } = selectedResult;
	const ToolResultRenderer = getToolResultRenderer(toolName);
	const ToolIcon = getToolIcon(toolName);

	return (
		<aside className="w-[400px] h-full border-l bg-background flex flex-col">
			{/* Header */}
			<div className="flex items-center justify-between p-4 border-b bg-muted/30">
				<div className="flex items-center gap-2">
					<ToolIcon className="w-4 h-4 text-muted-foreground" />
					<h3 className="font-medium text-sm">{toolName}</h3>
				</div>
				<div className="flex items-center gap-1">
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8"
						onClick={isPinned ? unpinPanel : pinPanel}
						title={isPinned ? "Unpin panel" : "Pin panel"}
					>
						<Pin className={`h-4 w-4 ${isPinned ? "fill-current" : ""}`} />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8"
						onClick={closePanel}
						title="Close panel"
					>
						<X className="h-4 w-4" />
					</Button>
				</div>
			</div>

			{/* Scrollable Content */}
			<div className="flex-1 overflow-y-auto">
				<div className="p-4">
					<Card className="p-4">
						<ToolResultRenderer
							toolName={toolName}
							args={args}
							result={result}
							error={error}
						/>
					</Card>
				</div>
			</div>
		</aside>
	);
}
