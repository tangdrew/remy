/**
 * TaskPropertiesPanel - Right sidebar for task properties (Linear-inspired)
 *
 * Shows editable task metadata:
 * - Status
 * - Priority
 * - Due date
 * - Tags
 * - Agent actionable toggle
 */

import { format } from "date-fns";
import {
	Bot,
	Calendar,
	CheckCircle2,
	Circle,
	Flag,
	Plus,
	X,
} from "lucide-react";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TaskPropertiesPanelProps {
	task: Task;
	onUpdateTask: (updates: Partial<Task>) => void;
}

const statusOptions = [
	{ value: "today", label: "Today", icon: Circle, color: "text-blue-500" },
	{
		value: "upcoming",
		label: "Upcoming",
		icon: Circle,
		color: "text-muted-foreground",
	},
	{
		value: "someday",
		label: "Someday",
		icon: Circle,
		color: "text-muted-foreground",
	},
	{ value: "done", label: "Done", icon: CheckCircle2, color: "text-green-500" },
];

const priorityOptions = [
	{
		value: "high",
		label: "High",
		color: "text-red-500",
		bgColor: "bg-red-500",
	},
	{
		value: "medium",
		label: "Medium",
		color: "text-yellow-500",
		bgColor: "bg-yellow-500",
	},
	{
		value: "low",
		label: "Low",
		color: "text-green-500",
		bgColor: "bg-green-500",
	},
];

export function TaskPropertiesPanel({
	task,
	onUpdateTask,
}: TaskPropertiesPanelProps) {
	const [newTag, setNewTag] = useState("");
	const [isAddingTag, setIsAddingTag] = useState(false);

	const handleStatusChange = useCallback(
		(value: string) => {
			onUpdateTask({ status: value as Task["status"] });
		},
		[onUpdateTask],
	);

	const handlePriorityChange = useCallback(
		(value: string) => {
			onUpdateTask({ priority: value as Task["priority"] });
		},
		[onUpdateTask],
	);

	const handleDueDateChange = useCallback(
		(date: Date | undefined) => {
			onUpdateTask({ dueDate: date });
		},
		[onUpdateTask],
	);

	const handleAgentActionableChange = useCallback(
		(checked: boolean) => {
			onUpdateTask({ agentActionable: checked });
		},
		[onUpdateTask],
	);

	const handleAddTag = useCallback(() => {
		const trimmed = newTag.trim();
		if (trimmed && !task.tags.includes(trimmed)) {
			onUpdateTask({ tags: [...task.tags, trimmed] });
		}
		setNewTag("");
		setIsAddingTag(false);
	}, [newTag, task.tags, onUpdateTask]);

	const handleRemoveTag = useCallback(
		(tagToRemove: string) => {
			onUpdateTask({ tags: task.tags.filter((t) => t !== tagToRemove) });
		},
		[task.tags, onUpdateTask],
	);

	const currentStatus = statusOptions.find((s) => s.value === task.status);
	const currentPriority = priorityOptions.find(
		(p) => p.value === task.priority,
	);

	return (
		<div className="w-64 border-l flex-shrink-0 overflow-y-auto bg-muted/30">
			<div className="p-4">
				{/* Header */}
				<h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-4">
					Properties
				</h3>

				<div className="space-y-4">
					{/* Status */}
					<PropertyRow label="Status">
						<Select value={task.status} onValueChange={handleStatusChange}>
							<SelectTrigger className="h-8 w-full border-0 bg-transparent hover:bg-muted px-2 -mx-2">
								<SelectValue>
									{currentStatus && (
										<div className="flex items-center gap-2">
											<currentStatus.icon
												className={cn("h-3.5 w-3.5", currentStatus.color)}
											/>
											<span className="text-sm">{currentStatus.label}</span>
										</div>
									)}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{statusOptions.map((status) => (
									<SelectItem key={status.value} value={status.value}>
										<div className="flex items-center gap-2">
											<status.icon
												className={cn("h-3.5 w-3.5", status.color)}
											/>
											<span>{status.label}</span>
										</div>
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</PropertyRow>

					{/* Priority */}
					<PropertyRow label="Priority">
						<Select value={task.priority} onValueChange={handlePriorityChange}>
							<SelectTrigger className="h-8 w-full border-0 bg-transparent hover:bg-muted px-2 -mx-2">
								<SelectValue>
									{currentPriority && (
										<div className="flex items-center gap-2">
											<Flag
												className={cn("h-3.5 w-3.5", currentPriority.color)}
											/>
											<span className="text-sm">{currentPriority.label}</span>
										</div>
									)}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{priorityOptions.map((priority) => (
									<SelectItem key={priority.value} value={priority.value}>
										<div className="flex items-center gap-2">
											<Flag className={cn("h-3.5 w-3.5", priority.color)} />
											<span>{priority.label}</span>
										</div>
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</PropertyRow>

					{/* Due Date */}
					<PropertyRow label="Due date">
						<Popover>
							<PopoverTrigger asChild>
								<Button
									variant="ghost"
									className={cn(
										"h-8 w-full justify-start px-2 -mx-2 font-normal",
										!task.dueDate && "text-muted-foreground",
									)}
								>
									<Calendar className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
									{task.dueDate ? (
										format(task.dueDate, "MMM d, yyyy")
									) : (
										<span className="text-muted-foreground">Set due date</span>
									)}
								</Button>
							</PopoverTrigger>
							<PopoverContent className="w-auto p-0" align="start">
								<CalendarPicker
									mode="single"
									selected={task.dueDate}
									onSelect={handleDueDateChange}
									initialFocus
								/>
								{task.dueDate && (
									<div className="p-2 border-t">
										<Button
											variant="ghost"
											size="sm"
											className="w-full text-destructive hover:text-destructive"
											onClick={() => handleDueDateChange(undefined)}
										>
											Clear due date
										</Button>
									</div>
								)}
							</PopoverContent>
						</Popover>
					</PropertyRow>

					{/* Tags */}
					<PropertyRow label="Labels">
						<div className="space-y-2">
							{task.tags.length > 0 && (
								<div className="flex flex-wrap gap-1">
									{task.tags.map((tag) => (
										<Badge
											key={tag}
											variant="secondary"
											className="text-xs pl-2 pr-1 py-0.5 gap-1"
										>
											{tag}
											<button
												type="button"
												onClick={() => handleRemoveTag(tag)}
												className="hover:bg-muted-foreground/20 rounded-sm p-0.5"
											>
												<X className="h-3 w-3" />
											</button>
										</Badge>
									))}
								</div>
							)}
							{isAddingTag ? (
								<div className="flex gap-1">
									<Input
										autoFocus
										value={newTag}
										onChange={(e) => setNewTag(e.target.value)}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												handleAddTag();
											} else if (e.key === "Escape") {
												setIsAddingTag(false);
												setNewTag("");
											}
										}}
										onBlur={handleAddTag}
										placeholder="Label name..."
										className="h-7 text-xs"
									/>
								</div>
							) : (
								<Button
									variant="ghost"
									size="sm"
									className="h-7 text-xs text-muted-foreground hover:text-foreground px-2 -mx-2"
									onClick={() => setIsAddingTag(true)}
								>
									<Plus className="h-3 w-3 mr-1" />
									Add label
								</Button>
							)}
						</div>
					</PropertyRow>

					{/* Agent Actionable */}
					<PropertyRow label="AI Agent">
						<div className="flex items-center justify-between">
							<div className="flex items-center gap-2">
								<Bot
									className={cn(
										"h-3.5 w-3.5",
										task.agentActionable
											? "text-primary"
											: "text-muted-foreground",
									)}
								/>
								<span className="text-sm">
									{task.agentActionable ? "Enabled" : "Disabled"}
								</span>
							</div>
							<Switch
								checked={task.agentActionable}
								onCheckedChange={handleAgentActionableChange}
							/>
						</div>
					</PropertyRow>
				</div>
			</div>
		</div>
	);
}

// Helper component for property rows
function PropertyRow({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div>
			<div className="text-xs text-muted-foreground mb-1.5">{label}</div>
			{children}
		</div>
	);
}
