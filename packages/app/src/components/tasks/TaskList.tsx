/**
 * TaskList - GTD-focused task list with Inbox and Next Actions
 *
 * Features:
 * - Inbox section for uncategorized tasks (GTD capture)
 * - Next Actions list for prioritized tasks
 * - Sorting by due date or manual order
 * - Drag and drop for manual sorting using dnd-kit
 */

import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { format, isPast, isThisWeek, isToday, isTomorrow } from "date-fns";
import { generateKeyBetween } from "fractional-indexing";
import {
	ArrowDownNarrowWide,
	ArrowUpNarrowWide,
	Calendar,
	GripVertical,
	Inbox,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { RichTextContent } from "@/components/ui/rich-text-content";
import type { Task } from "@/types/task";

interface TaskListProps {
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
	onUpdateSortOrder?: (taskId: string, sortOrder: string) => void;
}

type SortOption = "due-date-asc" | "due-date-desc" | "priority" | "manual";

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

const priorityOrder = { high: 0, medium: 1, low: 2 };

function getDueDateLabel(date: Date): { label: string; className: string } {
	if (isPast(date) && !isToday(date)) {
		return { label: "Overdue", className: "text-red-600 font-medium" };
	}
	if (isToday(date)) {
		return { label: "Today", className: "text-orange-600 font-medium" };
	}
	if (isTomorrow(date)) {
		return { label: "Tomorrow", className: "text-blue-600" };
	}
	if (isThisWeek(date)) {
		return { label: format(date, "EEEE"), className: "text-muted-foreground" };
	}
	return {
		label: format(date, "MMM d"),
		className: "text-muted-foreground",
	};
}

interface TaskRowProps {
	task: Task;
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
	showDragHandle?: boolean;
}

function TaskRow({
	task,
	onTaskClick,
	onToggleComplete,
	showDragHandle,
}: TaskRowProps) {
	const dueDateInfo = task.dueDate ? getDueDateLabel(task.dueDate) : null;

	const handleCheckboxChange = () => {
		onToggleComplete?.(task.id);
	};

	return (
		<button
			type="button"
			className={cn(
				"flex items-center gap-3 px-3 py-2.5 rounded-md hover:bg-muted/50 cursor-pointer group transition-colors w-full text-left",
				task.completed && "opacity-50",
			)}
			onClick={() => onTaskClick?.(task)}
		>
			{showDragHandle && (
				<GripVertical className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity cursor-grab" />
			)}
			<Checkbox
				checked={task.completed}
				onCheckedChange={handleCheckboxChange}
				onClick={(e) => e.stopPropagation()}
			/>
			<div
				className={cn(
					"w-2 h-2 rounded-full flex-shrink-0",
					priorityColors[task.priority],
				)}
			/>
			<div className="flex-1 min-w-0">
				<div className={cn("font-medium", task.completed && "line-through")}>
					{task.title}
				</div>
				{task.description && (
					<RichTextContent
						content={task.description}
						truncate
						className="text-sm text-muted-foreground"
					/>
				)}
			</div>
			<div className="flex items-center gap-2 flex-shrink-0">
				{task.agentActionable && (
					<Badge variant="secondary" className="text-xs">
						Agent
					</Badge>
				)}
				{task.tags.slice(0, 2).map((tag) => (
					<Badge
						key={tag}
						variant="outline"
						className="text-xs hidden sm:inline-flex"
					>
						{tag}
					</Badge>
				))}
				{dueDateInfo && (
					<span
						className={cn("text-sm whitespace-nowrap", dueDateInfo.className)}
					>
						{dueDateInfo.label}
					</span>
				)}
			</div>
		</button>
	);
}

interface SortableTaskRowProps {
	task: Task;
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
}

function SortableTaskRow({
	task,
	onTaskClick,
	onToggleComplete,
}: SortableTaskRowProps) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: task.id });

	const style = {
		transform: CSS.Transform.toString(transform),
		transition,
	};

	const dueDateInfo = task.dueDate ? getDueDateLabel(task.dueDate) : null;

	const handleCheckboxChange = () => {
		onToggleComplete?.(task.id);
	};

	return (
		<div
			ref={setNodeRef}
			style={style}
			className={cn(
				"flex items-center gap-3 px-3 py-2.5 rounded-md hover:bg-muted/50 group transition-colors bg-background",
				isDragging && "opacity-50 shadow-lg z-50",
				task.completed && "opacity-50",
			)}
		>
			<button
				type="button"
				className="touch-none cursor-grab active:cursor-grabbing p-1 -m-1 hover:bg-muted rounded"
				{...attributes}
				{...listeners}
			>
				<GripVertical className="h-4 w-4 text-muted-foreground" />
			</button>
			<Checkbox
				checked={task.completed}
				onCheckedChange={handleCheckboxChange}
			/>
			<button
				type="button"
				className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
				onClick={() => onTaskClick?.(task)}
			>
				<div
					className={cn(
						"w-2 h-2 rounded-full flex-shrink-0",
						priorityColors[task.priority],
					)}
				/>
				<div className="flex-1 min-w-0">
					<div className={cn("font-medium", task.completed && "line-through")}>
						{task.title}
					</div>
					{task.description && (
						<RichTextContent
							content={task.description}
							truncate
							className="text-sm text-muted-foreground"
						/>
					)}
				</div>
				<div className="flex items-center gap-2 flex-shrink-0">
					{task.agentActionable && (
						<Badge variant="secondary" className="text-xs">
							Agent
						</Badge>
					)}
					{task.tags.slice(0, 2).map((tag) => (
						<Badge
							key={tag}
							variant="outline"
							className="text-xs hidden sm:inline-flex"
						>
							{tag}
						</Badge>
					))}
					{dueDateInfo && (
						<span
							className={cn("text-sm whitespace-nowrap", dueDateInfo.className)}
						>
							{dueDateInfo.label}
						</span>
					)}
				</div>
			</button>
		</div>
	);
}

interface SortButtonProps {
	sortOption: SortOption;
	onSortChange: (option: SortOption) => void;
}

function SortButton({ sortOption, onSortChange }: SortButtonProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" size="sm" className="h-7 text-xs gap-1">
					{sortOption === "due-date-asc" && (
						<>
							<ArrowUpNarrowWide className="h-3.5 w-3.5" />
							Due Date
						</>
					)}
					{sortOption === "due-date-desc" && (
						<>
							<ArrowDownNarrowWide className="h-3.5 w-3.5" />
							Due Date
						</>
					)}
					{sortOption === "priority" && (
						<>
							<ArrowUpNarrowWide className="h-3.5 w-3.5" />
							Priority
						</>
					)}
					{sortOption === "manual" && (
						<>
							<GripVertical className="h-3.5 w-3.5" />
							Manual
						</>
					)}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem onClick={() => onSortChange("priority")}>
					<ArrowUpNarrowWide className="h-4 w-4 mr-2" />
					Priority
				</DropdownMenuItem>
				<DropdownMenuItem onClick={() => onSortChange("due-date-asc")}>
					<Calendar className="h-4 w-4 mr-2" />
					Due Date (earliest first)
				</DropdownMenuItem>
				<DropdownMenuItem onClick={() => onSortChange("due-date-desc")}>
					<Calendar className="h-4 w-4 mr-2" />
					Due Date (latest first)
				</DropdownMenuItem>
				<DropdownMenuItem onClick={() => onSortChange("manual")}>
					<GripVertical className="h-4 w-4 mr-2" />
					Manual
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function TaskList({
	tasks,
	onTaskClick,
	onToggleComplete,
	onUpdateSortOrder,
}: TaskListProps) {
	const [sortOption, setSortOption] = useState<SortOption>("priority");

	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	// Separate inbox and actionable tasks
	const { inboxTasks, actionableTasks } = useMemo(() => {
		const inbox: Task[] = [];
		const actionable: Task[] = [];

		tasks.forEach((task) => {
			if (task.completed) return; // Skip completed tasks in main view
			if (task.status === "inbox") {
				inbox.push(task);
			} else {
				actionable.push(task);
			}
		});

		return { inboxTasks: inbox, actionableTasks: actionable };
	}, [tasks]);

	// Sort actionable tasks based on selected option
	const sortedActionableTasks = useMemo(() => {
		const sorted = [...actionableTasks];

		switch (sortOption) {
			case "due-date-asc":
				sorted.sort((a, b) => {
					if (!a.dueDate && !b.dueDate) return 0;
					if (!a.dueDate) return 1;
					if (!b.dueDate) return -1;
					return a.dueDate.getTime() - b.dueDate.getTime();
				});
				break;
			case "due-date-desc":
				sorted.sort((a, b) => {
					if (!a.dueDate && !b.dueDate) return 0;
					if (!a.dueDate) return 1;
					if (!b.dueDate) return -1;
					return b.dueDate.getTime() - a.dueDate.getTime();
				});
				break;
			case "priority":
				sorted.sort((a, b) => {
					const priorityDiff =
						priorityOrder[a.priority] - priorityOrder[b.priority];
					if (priorityDiff !== 0) return priorityDiff;
					// Secondary sort by due date
					if (!a.dueDate && !b.dueDate) return 0;
					if (!a.dueDate) return 1;
					if (!b.dueDate) return -1;
					return a.dueDate.getTime() - b.dueDate.getTime();
				});
				break;
			case "manual":
				// Sort by sortOrder for manual mode
				// IMPORTANT: Use raw string comparison (< >) not localeCompare
				// because fractional-indexing generates keys that rely on ASCII ordering
				// where uppercase letters (Z=90) come before lowercase (a=97)
				sorted.sort((a, b) => {
					if (!a.sortOrder && !b.sortOrder) {
						return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
					}
					if (!a.sortOrder) return 1;
					if (!b.sortOrder) return -1;
					if (a.sortOrder < b.sortOrder) return -1;
					if (a.sortOrder > b.sortOrder) return 1;
					// Tiebreaker: sort by ID for stable ordering
					return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
				});
				break;
		}

		return sorted;
	}, [actionableTasks, sortOption]);

	// Get completed tasks
	const completedTasks = useMemo(() => {
		return tasks.filter((task) => task.completed);
	}, [tasks]);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;

		if (!over || active.id === over.id || !onUpdateSortOrder) {
			return;
		}

		const oldIndex = sortedActionableTasks.findIndex(
			(task) => task.id === active.id,
		);
		const newIndex = sortedActionableTasks.findIndex(
			(task) => task.id === over.id,
		);

		if (oldIndex === -1 || newIndex === -1) {
			return;
		}

		// Get the new order after the move
		const reorderedTasks = arrayMove(sortedActionableTasks, oldIndex, newIndex);
		const movedTaskNewIndex = newIndex;

		// Find valid before/after keys by scanning outward from the target position
		// This handles cases where adjacent tasks have null, duplicate, or invalid sortOrders
		let beforeKey: string | null = null;
		let afterKey: string | null = null;

		// Scan backwards for a valid beforeKey
		for (let i = movedTaskNewIndex - 1; i >= 0; i--) {
			const key = reorderedTasks[i]?.sortOrder;
			if (key) {
				beforeKey = key;
				break;
			}
		}

		// Scan forwards for a valid afterKey that is strictly greater than beforeKey
		for (let i = movedTaskNewIndex + 1; i < reorderedTasks.length; i++) {
			const key = reorderedTasks[i]?.sortOrder;
			if (key && (beforeKey === null || key > beforeKey)) {
				afterKey = key;
				break;
			}
			// Continue scanning if key is null or not greater than beforeKey
		}

		// Generate the new sort order
		const newSortOrder = generateKeyBetween(beforeKey, afterKey);
		onUpdateSortOrder(active.id as string, newSortOrder);
	};

	const taskIds = useMemo(
		() => sortedActionableTasks.map((task) => task.id),
		[sortedActionableTasks],
	);

	return (
		<div className="space-y-4">
			{/* Inbox Section - GTD Capture */}
			{inboxTasks.length > 0 && (
				<Card className="border-dashed">
					<CardHeader className="pb-2">
						<div className="flex items-center justify-between">
							<CardTitle className="text-base flex items-center gap-2">
								<Inbox className="h-4 w-4" />
								Inbox
								<Badge variant="secondary" className="ml-1">
									{inboxTasks.length}
								</Badge>
							</CardTitle>
							<span className="text-xs text-muted-foreground">
								Process and organize these tasks
							</span>
						</div>
					</CardHeader>
					<CardContent className="pt-0">
						<div className="divide-y divide-border/50">
							{inboxTasks.map((task) => (
								<TaskRow
									key={task.id}
									task={task}
									onTaskClick={onTaskClick}
									onToggleComplete={onToggleComplete}
								/>
							))}
						</div>
					</CardContent>
				</Card>
			)}

			{/* Next Actions - Prioritized Tasks */}
			<Card>
				<CardHeader className="pb-2">
					<div className="flex items-center justify-between">
						<CardTitle className="text-base">Next Actions</CardTitle>
						<div className="flex items-center gap-2">
							<span className="text-xs text-muted-foreground">Sort by:</span>
							<SortButton
								sortOption={sortOption}
								onSortChange={setSortOption}
							/>
						</div>
					</div>
				</CardHeader>
				<CardContent className="pt-0">
					{sortedActionableTasks.length === 0 ? (
						<div className="py-8 text-center text-muted-foreground">
							<p>No tasks yet. Create one to get started!</p>
							<p className="text-sm mt-1">
								Tasks will appear here once you process them from your inbox.
							</p>
						</div>
					) : sortOption === "manual" ? (
						<DndContext
							sensors={sensors}
							collisionDetection={closestCenter}
							onDragEnd={handleDragEnd}
						>
							<SortableContext
								items={taskIds}
								strategy={verticalListSortingStrategy}
							>
								<div className="divide-y divide-border/50">
									{sortedActionableTasks.map((task) => (
										<SortableTaskRow
											key={task.id}
											task={task}
											onTaskClick={onTaskClick}
											onToggleComplete={onToggleComplete}
										/>
									))}
								</div>
							</SortableContext>
						</DndContext>
					) : (
						<div className="divide-y divide-border/50">
							{sortedActionableTasks.map((task) => (
								<TaskRow
									key={task.id}
									task={task}
									onTaskClick={onTaskClick}
									onToggleComplete={onToggleComplete}
									showDragHandle={false}
								/>
							))}
						</div>
					)}
				</CardContent>
			</Card>

			{/* Completed Tasks */}
			{completedTasks.length > 0 && (
				<Card className="opacity-60">
					<CardHeader className="pb-2">
						<CardTitle className="text-base text-muted-foreground">
							Completed
							<Badge variant="outline" className="ml-2">
								{completedTasks.length}
							</Badge>
						</CardTitle>
					</CardHeader>
					<CardContent className="pt-0">
						<div className="divide-y divide-border/50">
							{completedTasks.slice(0, 5).map((task) => (
								<TaskRow
									key={task.id}
									task={task}
									onTaskClick={onTaskClick}
									onToggleComplete={onToggleComplete}
								/>
							))}
							{completedTasks.length > 5 && (
								<div className="py-2 text-center text-sm text-muted-foreground">
									+{completedTasks.length - 5} more completed tasks
								</div>
							)}
						</div>
					</CardContent>
				</Card>
			)}
		</div>
	);
}
