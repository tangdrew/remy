/**
 * ToolUseCard - Display tool calls with collapsible parameters
 */

import { ChevronDown, ChevronRight, Wrench } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ToolCall } from "@/types/thread";

interface ToolUseCardProps {
	toolCall: ToolCall;
}

export function ToolUseCard({ toolCall }: ToolUseCardProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	return (
		<Card className="border-l-4 border-l-blue-500 bg-blue-50 dark:bg-blue-950/20">
			<div className="p-3">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2">
						<Wrench className="h-4 w-4 text-blue-600 dark:text-blue-400" />
						<span className="font-semibold text-sm">{toolCall.name}</span>
					</div>
					<Button
						variant="ghost"
						size="sm"
						onClick={() => setIsExpanded(!isExpanded)}
						className="h-6 px-2"
					>
						{isExpanded ? (
							<ChevronDown className="h-4 w-4" />
						) : (
							<ChevronRight className="h-4 w-4" />
						)}
					</Button>
				</div>

				{isExpanded && (
					<div className="mt-2 space-y-2">
						<div>
							<p className="text-xs font-medium text-muted-foreground mb-1">
								Parameters:
							</p>
							<pre className="text-xs bg-background/50 rounded p-2 overflow-x-auto">
								{JSON.stringify(toolCall.parameters, null, 2)}
							</pre>
						</div>

						{toolCall.result !== undefined && (
							<div>
								<p className="text-xs font-medium text-muted-foreground mb-1">
									Result:
								</p>
								<pre className="text-xs bg-background/50 rounded p-2 overflow-x-auto">
									{JSON.stringify(toolCall.result, null, 2)}
								</pre>
							</div>
						)}
					</div>
				)}
			</div>
		</Card>
	);
}
