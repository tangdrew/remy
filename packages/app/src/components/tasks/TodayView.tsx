/**
 * TodayView - Daily focus view for tasks
 *
 * Features:
 * - Shows tasks with status='today' (explicit commitment)
 * - Shows tasks scheduled for today (scheduledAt = today's date)
 * - Shows overdue tasks (dueDate in the past, not completed)
 * - Displays task counts for each section
 * - Supports drag-drop ordering within each section
 * - Uses useTasks hook getTasksByStatus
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
import { Link } from "@tanstack/react-router";
import { format, isPast, isToday, startOfDay } from "date-fns";
import { generateKeyBetween } from "fractional-indexing";
import {
	AlertTriangle,
	Bot,
	Calendar,
	CheckCircle2,
	ChevronRight,
	Clock,
	GripVertical,
	Sun,
} from "lucide-react";
import { useMemo, useState } from "react";
import { AssignToAIModal } from "@/components/orchestrator/AssignToAIModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TodayViewProps {
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
	onUpdateSortOrder?: (taskId: string, sortOrder: string) => void;
}

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

interface SortableTaskRowProps {
	task: Task;
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
	onAssignToAI?: (task: Task) => void;
}

function SortableTaskRow({
	task,
	onTaskClick,
	onToggleComplete,
	onAssignToAI,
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
					{task.dueDate && (
						<span className="text-xs text-muted-foreground">
							{format(task.dueDate, "MMM d")}
						</span>
					)}
				</div>
			</button>
			<Button
				variant="ghost"
				size="icon"
				className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
				onClick={(e) => {
					e.stopPropagation();
					onAssignToAI?.(task);
				}}
			>
				<Bot className="h-3 w-3" />
			</Button>
			<Link
				to="/tasks/$taskId"
				params={{ taskId: task.id }}
				onClick={(e) => e.stopPropagation()}
			>
				<Button
					variant="ghost"
					size="icon"
					className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
				>
					<ChevronRight className="h-3 w-3" />
				</Button>
			</Link>
		</div>
	);
}

interface TaskSectionProps {
	title: string;
	icon: React.ReactNode;
	tasks: Task[];
	emptyMessage: string;
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
	onUpdateSortOrder?: (taskId: string, sortOrder: string) => void;
	onAssignToAI?: (task: Task) => void;
	variant?: "default" | "warning" | "accent";
}

function TaskSection({
	title,
	icon,
	tasks,
	emptyMessage,
	onTaskClick,
	onToggleComplete,
	onUpdateSortOrder,
	onAssignToAI,
	variant = "default",
}: TaskSectionProps) {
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

	const sortedTasks = useMemo(() => {
		// Sort by sortOrder for drag-drop, with fallback to priority
		const sorted = [...tasks];
		sorted.sort((a, b) => {
			if (!a.sortOrder && !b.sortOrder) {
				// Fallback: sort by priority then ID
				const priorityOrder = { high: 0, medium: 1, low: 2 };
				const priorityDiff =
					priorityOrder[a.priority] - priorityOrder[b.priority];
				if (priorityDiff !== 0) return priorityDiff;
				return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
			}
			if (!a.sortOrder) return 1;
			if (!b.sortOrder) return -1;
			if (a.sortOrder < b.sortOrder) return -1;
			if (a.sortOrder > b.sortOrder) return 1;
			return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
		});
		return sorted;
	}, [tasks]);

	const taskIds = useMemo(
		() => sortedTasks.map((task) => task.id),
		[sortedTasks],
	);

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;

		if (!over || active.id === over.id || !onUpdateSortOrder) {
			return;
		}

		const oldIndex = sortedTasks.findIndex((task) => task.id === active.id);
		const newIndex = sortedTasks.findIndex((task) => task.id === over.id);

		if (oldIndex === -1 || newIndex === -1) {
			return;
		}

		// Get the new order after the move
		const reorderedTasks = arrayMove(sortedTasks, oldIndex, newIndex);
		const movedTaskNewIndex = newIndex;

		// Find valid before/after keys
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

		// Scan forwards for a valid afterKey
		for (let i = movedTaskNewIndex + 1; i < reorderedTasks.length; i++) {
			const key = reorderedTasks[i]?.sortOrder;
			if (key && (beforeKey === null || key > beforeKey)) {
				afterKey = key;
				break;
			}
		}

		// Generate the new sort order
		const newSortOrder = generateKeyBetween(beforeKey, afterKey);
		onUpdateSortOrder(active.id as string, newSortOrder);
	};

	const cardVariantClasses = {
		default: "",
		warning: "border-orange-200 dark:border-orange-900/50",
		accent: "border-blue-200 dark:border-blue-900/50",
	};

	return (
		<Card className={cn(cardVariantClasses[variant])}>
			<CardHeader className="pb-2">
				<div className="flex items-center justify-between">
					<CardTitle className="text-base flex items-center gap-2">
						{icon}
						{title}
						<Badge
							variant={variant === "warning" ? "destructive" : "secondary"}
							className="ml-1"
						>
							{tasks.length}
						</Badge>
					</CardTitle>
				</div>
			</CardHeader>
			<CardContent className="pt-0">
				{tasks.length === 0 ? (
					<div className="py-6 text-center text-muted-foreground text-sm">
						{emptyMessage}
					</div>
				) : (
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
								{sortedTasks.map((task) => (
									<SortableTaskRow
										key={task.id}
										task={task}
										onTaskClick={onTaskClick}
										onToggleComplete={onToggleComplete}
										onAssignToAI={onAssignToAI}
									/>
								))}
							</div>
						</SortableContext>
					</DndContext>
				)}
			</CardContent>
		</Card>
	);
}

export function TodayView({
	tasks,
	onTaskClick,
	onToggleComplete,
	onUpdateSortOrder,
}: TodayViewProps) {
	const [taskToAssign, setTaskToAssign] = useState<Task | null>(null);

	// Categorize tasks - include completed tasks that would have shown if incomplete
	const { committedTasks, scheduledTasks, overdueTasks, completedTodayTasks } =
		useMemo(() => {
			const committed: Task[] = [];
			const scheduled: Task[] = [];
			const overdue: Task[] = [];
			const completedToday: Task[] = [];
			const categorizedIds = new Set<string>();
			const todayStart = startOfDay(new Date());

			tasks.forEach((task) => {
				// For completed tasks, check if they would have shown in a section
				// For incomplete tasks, categorize normally
				const wouldBeOverdue =
					task.dueDate && isPast(task.dueDate) && !isToday(task.dueDate);
				const wouldBeScheduled = task.scheduledAt && isToday(task.scheduledAt);

				// Overdue: has dueDate in the past (not today)
				// Include completed tasks if they had an overdue dueDate
				if (wouldBeOverdue && !task.completed) {
					overdue.push(task);
					categorizedIds.add(task.id);
					return;
				}

				// Committed: status = 'today' (or was 'today' before completion)
				// Note: when a task is completed, status changes to 'done', so we can't rely on status alone
				// We include completed tasks that were scheduled for today or had status 'today'
				if (!task.completed && task.status === "today") {
					committed.push(task);
					categorizedIds.add(task.id);
					return;
				}

				// Scheduled: scheduledAt = today's date
				if (wouldBeScheduled && !task.completed) {
					scheduled.push(task);
					categorizedIds.add(task.id);
					return;
				}

				// Handle completed tasks - only show if completed today
				if (
					task.completed &&
					task.completedAt &&
					task.completedAt >= todayStart
				) {
					// If it had a past due date (overdue) and was completed today
					if (wouldBeOverdue) {
						overdue.push(task);
						categorizedIds.add(task.id);
						return;
					}

					// If it was scheduled for today
					if (wouldBeScheduled) {
						scheduled.push(task);
						categorizedIds.add(task.id);
						return;
					}

					// Otherwise, add to "Completed Today" section
					completedToday.push(task);
					categorizedIds.add(task.id);
				}
			});

			return {
				committedTasks: committed,
				scheduledTasks: scheduled,
				overdueTasks: overdue,
				completedTodayTasks: completedToday,
			};
		}, [tasks]);

	// Count only incomplete tasks for the header
	const activeCount =
		committedTasks.filter((t) => !t.completed).length +
		scheduledTasks.filter((t) => !t.completed).length +
		overdueTasks.filter((t) => !t.completed).length;

	const hasAnyTasks =
		committedTasks.length > 0 ||
		scheduledTasks.length > 0 ||
		overdueTasks.length > 0 ||
		completedTodayTasks.length > 0;

	return (
		<div className="space-y-4">
			{/* Header with active task count */}
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-3">
					<Sun className="h-6 w-6 text-orange-500" />
					<div>
						<h2 className="text-2xl font-bold">Today</h2>
						<p className="text-sm text-muted-foreground">
							{format(new Date(), "EEEE, MMMM d, yyyy")}
						</p>
					</div>
				</div>
				<div className="text-right">
					<div className="text-3xl font-bold">{activeCount}</div>
					<div className="text-sm text-muted-foreground">
						task{activeCount !== 1 ? "s" : ""} remaining
					</div>
				</div>
			</div>

			{/* Overdue Tasks - Show first if any */}
			{overdueTasks.length > 0 && (
				<TaskSection
					title="Overdue"
					icon={<AlertTriangle className="h-4 w-4 text-red-500" />}
					tasks={overdueTasks}
					emptyMessage="No overdue tasks"
					onTaskClick={onTaskClick}
					onToggleComplete={onToggleComplete}
					onUpdateSortOrder={onUpdateSortOrder}
					onAssignToAI={setTaskToAssign}
					variant="warning"
				/>
			)}

			{/* Committed Tasks - status='today' */}
			<TaskSection
				title="Committed Today"
				icon={<Sun className="h-4 w-4 text-orange-500" />}
				tasks={committedTasks}
				emptyMessage="No tasks committed for today. Add tasks with status='today' to focus on them."
				onTaskClick={onTaskClick}
				onToggleComplete={onToggleComplete}
				onUpdateSortOrder={onUpdateSortOrder}
				onAssignToAI={setTaskToAssign}
			/>

			{/* Scheduled Tasks - scheduledAt=today */}
			<TaskSection
				title="Scheduled Today"
				icon={<Clock className="h-4 w-4 text-blue-500" />}
				tasks={scheduledTasks}
				emptyMessage="No tasks scheduled for today."
				onTaskClick={onTaskClick}
				onToggleComplete={onToggleComplete}
				onUpdateSortOrder={onUpdateSortOrder}
				onAssignToAI={setTaskToAssign}
				variant="accent"
			/>

			{/* Completed Today - Other tasks completed today (subtle) */}
			{completedTodayTasks.length > 0 && (
				<Card className="opacity-60">
					<CardHeader className="pb-2">
						<div className="flex items-center justify-between">
							<CardTitle className="text-base flex items-center gap-2 text-muted-foreground">
								<CheckCircle2 className="h-4 w-4 text-green-500" />
								Completed Today
								<Badge variant="secondary" className="ml-1">
									{completedTodayTasks.length}
								</Badge>
							</CardTitle>
						</div>
					</CardHeader>
					<CardContent className="pt-0">
						<div className="divide-y divide-border/50">
							{completedTodayTasks.map((task) => (
								<div
									key={task.id}
									className="flex items-center gap-3 px-3 py-2.5 rounded-md hover:bg-muted/50 transition-colors opacity-50"
								>
									<div className="w-4" /> {/* Spacer for alignment */}
									<Checkbox
										checked={task.completed}
										onCheckedChange={() => onToggleComplete?.(task.id)}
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
											<div className="font-medium line-through">
												{task.title}
											</div>
										</div>
									</button>
								</div>
							))}
						</div>
					</CardContent>
				</Card>
			)}

			{/* Empty state when no tasks at all */}
			{!hasAnyTasks && (
				<Card className="border-dashed">
					<CardContent className="py-12 text-center">
						<Calendar className="h-12 w-12 text-muted-foreground/50 mx-auto mb-4" />
						<h3 className="text-lg font-medium mb-2">Clear Day Ahead</h3>
						<p className="text-sm text-muted-foreground max-w-md mx-auto">
							You have no tasks for today. Check your inbox or schedule tasks to
							focus on them here.
						</p>
					</CardContent>
				</Card>
			)}

			<AssignToAIModal
				task={taskToAssign}
				open={!!taskToAssign}
				onOpenChange={(open) => !open && setTaskToAssign(null)}
			/>
		</div>
	);
}
