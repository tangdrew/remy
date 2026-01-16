/**
 * TaskInfoSidebar - Shows task metadata in Focus Mode
 */

import { format } from "date-fns";
import { Calendar, FileText, Flag, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TaskInfoSidebarProps {
	task: Task;
}

const priorityConfig = {
	high: { label: "High", color: "text-red-500" },
	medium: { label: "Medium", color: "text-yellow-500" },
	low: { label: "Low", color: "text-green-500" },
};

export function TaskInfoSidebar({ task }: TaskInfoSidebarProps) {
	const priority = priorityConfig[task.priority];

	return (
		<div className="p-4 space-y-6">
			{/* Task Title */}
			<div>
				<h2 className="font-semibold text-lg">{task.title}</h2>
				{task.description && (
					<div className="text-sm text-muted-foreground mt-1">
						<RichTextContent content={task.description} />
					</div>
				)}
			</div>

			{/* Metadata */}
			<div className="space-y-3">
				{/* Due Date */}
				{task.dueDate && (
					<div className="flex items-center gap-2 text-sm">
						<Calendar className="h-4 w-4 text-muted-foreground" />
						<span>Due {format(task.dueDate, "MMM d, yyyy")}</span>
					</div>
				)}

				{/* Priority */}
				<div className="flex items-center gap-2 text-sm">
					<Flag className={cn("h-4 w-4", priority.color)} />
					<span>{priority.label} Priority</span>
				</div>

				{/* Tags */}
				{task.tags.length > 0 && (
					<div className="flex items-start gap-2 text-sm">
						<Tag className="h-4 w-4 text-muted-foreground mt-0.5" />
						<div className="flex flex-wrap gap-1">
							{task.tags.map((tag) => (
								<Badge key={tag} variant="secondary" className="text-xs">
									{tag}
								</Badge>
							))}
						</div>
					</div>
				)}

				{/* Agent actionable */}
				{task.agentActionable && (
					<div className="flex items-center gap-2 text-sm">
						<FileText className="h-4 w-4 text-primary" />
						<span className="text-primary">Agent Actionable</span>
					</div>
				)}
			</div>

			{/* Notes Section (placeholder for Obsidian integration) */}
			<div className="pt-4 border-t">
				<h3 className="text-sm font-medium mb-2 text-muted-foreground">
					Notes
				</h3>
				<p className="text-sm text-muted-foreground italic">
					Obsidian note preview coming soon...
				</p>
			</div>
		</div>
	);
}
