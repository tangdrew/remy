/**
 * TaskDetailModal - Full task editing dialog
 */

import { format } from "date-fns";
import { CalendarIcon, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { NotesEditor } from "@/components/task-details/NotesEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import type { Task, TaskPriority, TaskStatus } from "@/types/task";

interface TaskDetailModalProps {
	task?: Task;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSave: (data: TaskFormData) => void;
	onDelete?: (taskId: string) => void;
}

export interface TaskFormData {
	title: string;
	description?: string;
	dueDate?: Date;
	scheduledAt?: Date;
	priority: TaskPriority;
	status: TaskStatus;
	tags: string[];
	agentActionable?: boolean;
}

export function TaskDetailModal({
	task,
	open,
	onOpenChange,
	onSave,
	onDelete,
}: TaskDetailModalProps) {
	const titleId = useId();
	const descriptionId = useId();
	const priorityId = useId();
	const statusId = useId();
	const scheduledAtId = useId();
	const tagsId = useId();
	const agentActionableId = useId();

	const [formData, setFormData] = useState<TaskFormData>({
		title: "",
		description: "",
		priority: "medium",
		status: "inbox",
		tags: [],
		agentActionable: false,
	});
	const [tagInput, setTagInput] = useState("");

	useEffect(() => {
		if (task) {
			setFormData({
				title: task.title,
				description: task.description,
				dueDate: task.dueDate,
				scheduledAt: task.scheduledAt,
				priority: task.priority,
				status: task.status,
				tags: task.tags,
				agentActionable: task.agentActionable,
			});
		} else {
			setFormData({
				title: "",
				description: "",
				priority: "medium",
				status: "inbox",
				tags: [],
				agentActionable: false,
			});
		}
	}, [task]);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		onSave(formData);
		onOpenChange(false);
	};

	const handleAddTag = () => {
		if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
			setFormData((prev) => ({
				...prev,
				tags: [...prev.tags, tagInput.trim()],
			}));
			setTagInput("");
		}
	};

	const handleRemoveTag = (tag: string) => {
		setFormData((prev) => ({
			...prev,
			tags: prev.tags.filter((t) => t !== tag),
		}));
	};

	const handleDelete = () => {
		if (task && onDelete) {
			onDelete(task.id);
			onOpenChange(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{task ? "Edit Task" : "Create Task"}</DialogTitle>
					<DialogDescription>
						{task
							? "Update task details and organization."
							: "Add a new task to your workflow."}
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-6">
					<div className="space-y-2">
						<Label htmlFor={titleId}>Title *</Label>
						<Input
							id={titleId}
							value={formData.title}
							onChange={(e) =>
								setFormData((prev) => ({ ...prev, title: e.target.value }))
							}
							placeholder="Enter task title"
							required
						/>
					</div>

					<div className="space-y-2">
						<Label htmlFor={descriptionId}>Description</Label>
						<div className="border rounded-md p-3 min-h-[120px]">
							<NotesEditor
								content={formData.description || ""}
								onChange={(content) =>
									setFormData((prev) => ({
										...prev,
										description: content,
									}))
								}
								placeholder="Add details about this task"
							/>
						</div>
					</div>

					<div className="grid grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor={priorityId}>Priority</Label>
							<Select
								value={formData.priority}
								onValueChange={(value) =>
									setFormData((prev) => ({
										...prev,
										priority: value as TaskPriority,
									}))
								}
							>
								<SelectTrigger id={priorityId}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="high">High</SelectItem>
									<SelectItem value="medium">Medium</SelectItem>
									<SelectItem value="low">Low</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-2">
							<Label htmlFor={statusId}>Status</Label>
							<Select
								value={formData.status}
								onValueChange={(value) =>
									setFormData((prev) => ({
										...prev,
										status: value as TaskStatus,
										// Clear scheduledAt if status is not 'upcoming'
										scheduledAt:
											value === "upcoming" ? prev.scheduledAt : undefined,
									}))
								}
							>
								<SelectTrigger id={statusId}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="inbox">Inbox</SelectItem>
									<SelectItem value="today">Today</SelectItem>
									<SelectItem value="upcoming">Upcoming</SelectItem>
									<SelectItem value="anytime">Anytime</SelectItem>
									<SelectItem value="someday">Someday</SelectItem>
									<SelectItem value="waiting">Waiting</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>

					<div className="grid grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor={scheduledAtId}>Start Date</Label>
							<Popover>
								<PopoverTrigger asChild>
									<Button
										variant="outline"
										className={cn(
											"w-full justify-start text-left font-normal",
											!formData.scheduledAt && "text-muted-foreground",
										)}
									>
										<CalendarIcon className="mr-2 h-4 w-4" />
										{formData.scheduledAt
											? format(formData.scheduledAt, "PPP")
											: "When to start"}
									</Button>
								</PopoverTrigger>
								<PopoverContent className="w-auto p-0" align="start">
									<Calendar
										mode="single"
										selected={formData.scheduledAt}
										onSelect={(date) =>
											setFormData((prev) => ({
												...prev,
												scheduledAt: date,
												// Auto-set status to upcoming when scheduled date is set
												status: date ? "upcoming" : prev.status,
											}))
										}
										initialFocus
									/>
								</PopoverContent>
							</Popover>
							{formData.scheduledAt && (
								<button
									type="button"
									onClick={() =>
										setFormData((prev) => ({
											...prev,
											scheduledAt: undefined,
										}))
									}
									className="text-xs text-muted-foreground hover:text-foreground"
								>
									Clear start date
								</button>
							)}
						</div>

						<div className="space-y-2">
							<Label>Due Date</Label>
							<Popover>
								<PopoverTrigger asChild>
									<Button
										variant="outline"
										className={cn(
											"w-full justify-start text-left font-normal",
											!formData.dueDate && "text-muted-foreground",
										)}
									>
										<CalendarIcon className="mr-2 h-4 w-4" />
										{formData.dueDate
											? format(formData.dueDate, "PPP")
											: "Deadline"}
									</Button>
								</PopoverTrigger>
								<PopoverContent className="w-auto p-0" align="start">
									<Calendar
										mode="single"
										selected={formData.dueDate}
										onSelect={(date) =>
											setFormData((prev) => ({ ...prev, dueDate: date }))
										}
										initialFocus
									/>
								</PopoverContent>
							</Popover>
							{formData.dueDate && (
								<button
									type="button"
									onClick={() =>
										setFormData((prev) => ({
											...prev,
											dueDate: undefined,
										}))
									}
									className="text-xs text-muted-foreground hover:text-foreground"
								>
									Clear due date
								</button>
							)}
						</div>
					</div>

					<div className="space-y-2">
						<Label htmlFor={tagsId}>Tags</Label>
						<div className="flex gap-2">
							<Input
								id={tagsId}
								value={tagInput}
								onChange={(e) => setTagInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										handleAddTag();
									}
								}}
								placeholder="Add a tag"
							/>
							<Button type="button" onClick={handleAddTag} variant="outline">
								Add
							</Button>
						</div>
						{formData.tags.length > 0 && (
							<div className="flex flex-wrap gap-2 mt-2">
								{formData.tags.map((tag) => (
									<Badge key={tag} variant="secondary" className="gap-1">
										{tag}
										<button
											type="button"
											onClick={() => handleRemoveTag(tag)}
											className="ml-1 hover:text-destructive"
										>
											<X className="h-3 w-3" />
										</button>
									</Badge>
								))}
							</div>
						)}
					</div>

					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2">
							<Switch
								id={agentActionableId}
								checked={formData.agentActionable}
								onCheckedChange={(checked) =>
									setFormData((prev) => ({ ...prev, agentActionable: checked }))
								}
							/>
							<Label htmlFor={agentActionableId} className="cursor-pointer">
								Agent Actionable
							</Label>
						</div>
					</div>

					<DialogFooter className="gap-2">
						{task && onDelete && (
							<Button
								type="button"
								variant="destructive"
								onClick={handleDelete}
								className="mr-auto"
							>
								Delete
							</Button>
						)}
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit">Save</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
