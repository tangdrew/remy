/**
 * TemplateVariableDocs - Documentation for template variables
 *
 * Shows a collapsible section listing all available template variables
 * that can be used in prompt and title templates.
 */

import { ChevronDown } from "lucide-react";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";

const TEMPLATE_VARIABLES = [
	{
		variable: "{{timestamp}}",
		description: "ISO 8601 timestamp of when the schedule was triggered",
		example: "2024-01-15T10:30:00Z",
	},
	{
		variable: "{{date}}",
		description: "Human-readable date in local timezone",
		example: "January 15, 2024",
	},
	{
		variable: "{{time}}",
		description: "Human-readable time in local timezone",
		example: "10:30 AM",
	},
	{
		variable: "{{scheduleName}}",
		description: "Name of the schedule",
		example: "Daily Report",
	},
	{
		variable: "{{scheduleId}}",
		description: "Unique identifier of the schedule",
		example: "sched_abc123",
	},
];

export function TemplateVariableDocs() {
	return (
		<Collapsible>
			<CollapsibleTrigger asChild>
				<Button variant="outline" className="w-full justify-between">
					<span>Available Template Variables</span>
					<ChevronDown className="h-4 w-4" />
				</Button>
			</CollapsibleTrigger>
			<CollapsibleContent className="mt-4 space-y-3">
				<p className="text-sm text-muted-foreground">
					Use these variables in your prompt or title templates. They will be
					replaced with actual values when the schedule runs.
				</p>
				<div className="space-y-3">
					{TEMPLATE_VARIABLES.map((item) => (
						<div
							key={item.variable}
							className="border rounded-md p-3 space-y-1"
						>
							<div className="flex items-start justify-between gap-2">
								<code className="text-sm font-mono bg-muted px-2 py-0.5 rounded">
									{item.variable}
								</code>
							</div>
							<p className="text-sm text-muted-foreground">
								{item.description}
							</p>
							<p className="text-xs text-muted-foreground">
								<span className="font-medium">Example:</span> {item.example}
							</p>
						</div>
					))}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}
