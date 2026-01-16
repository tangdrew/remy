/**
 * UpcomingView - Calendar-style scheduled tasks view
 *
 * Features:
 * - Groups tasks by time periods: Today, Tomorrow, This Week, Next Week, Later
 * - Shows scheduled_at date for each task
 * - Uses useTasks hook getTasksByStatus('upcoming')
 */

import {
	addWeeks,
	endOfWeek,
	format,
	isPast,
	isThisWeek,
	isToday,
	isTomorrow,
	isWithinInterval,
	startOfWeek,
} from "date-fns";
import { Calendar, CalendarDays, Clock } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/utils";
import { RichTextContent } from "@/components/ui/rich-text-content";
import type { Task } from "@/types/task";

interface UpcomingViewProps {
	onTaskClick?: (task: Task) => void;
}

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

interface TaskGroup {
	title: string;
	icon: React.ReactNode;
	tasks: Task[];
	className?: string;
}

/**
 * Check if a date is in next week (not this week, but the following week)
 */
function isNextWeek(date: Date): boolean {
	const nextWeekStart = startOfWeek(addWeeks(new Date(), 1), {
		weekStartsOn: 0,
	});
	const nextWeekEnd = endOfWeek(addWeeks(new Date(), 1), { weekStartsOn: 0 });
	return isWithinInterval(date, { start: nextWeekStart, end: nextWeekEnd });
}

function getTimeGroupLabel(date: Date): string {
	if (isPast(date) && !isToday(date)) {
		return "overdue";
	}
	if (isToday(date)) {
		return "today";
	}
	if (isTomorrow(date)) {
		return "tomorrow";
	}
	if (isThisWeek(date)) {
		return "thisWeek";
	}
	if (isNextWeek(date)) {
		return "nextWeek";
	}
	return "later";
}

interface TaskRowProps {
	task: Task;
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
}

function TaskRow({ task, onTaskClick, onToggleComplete }: TaskRowProps) {
	const scheduledDate = task.scheduledAt;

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
				{scheduledDate && (
					<div className="flex items-center gap-1 text-sm text-muted-foreground">
						<Clock className="h-3.5 w-3.5" />
						<span>{format(scheduledDate, "MMM d")}</span>
					</div>
				)}
			</div>
		</button>
	);
}

export function UpcomingView({ onTaskClick }: UpcomingViewProps) {
	const { getTasksByStatus, toggleComplete } = useTasks();
	const upcomingTasks = getTasksByStatus("upcoming");

	// Group tasks by time period
	const groupedTasks = useMemo(() => {
		const groups: Record<
			string,
			{
				title: string;
				icon: React.ReactNode;
				tasks: Task[];
				className?: string;
			}
		> = {
			overdue: {
				title: "Overdue",
				icon: <Calendar className="h-4 w-4 text-red-600" />,
				tasks: [],
				className:
					"border-red-200 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20",
			},
			today: {
				title: "Today",
				icon: <Calendar className="h-4 w-4 text-orange-600" />,
				tasks: [],
				className:
					"border-orange-200 bg-orange-50/50 dark:border-orange-900 dark:bg-orange-950/20",
			},
			tomorrow: {
				title: "Tomorrow",
				icon: <Calendar className="h-4 w-4 text-blue-600" />,
				tasks: [],
			},
			thisWeek: {
				title: "This Week",
				icon: <CalendarDays className="h-4 w-4" />,
				tasks: [],
			},
			nextWeek: {
				title: "Next Week",
				icon: <CalendarDays className="h-4 w-4" />,
				tasks: [],
			},
			later: {
				title: "Later",
				icon: <Calendar className="h-4 w-4" />,
				tasks: [],
			},
		};

		// Filter out completed tasks and group by time period
		upcomingTasks
			.filter((task) => !task.completed && task.scheduledAt)
			.forEach((task) => {
				// Safe to assert since we filtered for scheduledAt existence
				if (task.scheduledAt) {
					const group = getTimeGroupLabel(task.scheduledAt);
					groups[group]?.tasks.push(task);
				}
			});

		// Sort tasks within each group by scheduled date
		Object.values(groups).forEach((group) => {
			group.tasks.sort((a, b) => {
				if (!a.scheduledAt || !b.scheduledAt) return 0;
				return a.scheduledAt.getTime() - b.scheduledAt.getTime();
			});
		});

		return groups;
	}, [upcomingTasks]);

	// Filter out empty groups
	const visibleGroups: TaskGroup[] = useMemo(() => {
		return Object.entries(groupedTasks)
			.filter(([_, group]) => group.tasks.length > 0)
			.map(([_, group]) => group);
	}, [groupedTasks]);

	if (upcomingTasks.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center py-16 text-center">
				<Calendar className="h-16 w-16 text-muted-foreground/50 mb-4" />
				<h3 className="text-lg font-semibold mb-2">No Scheduled Tasks</h3>
				<p className="text-muted-foreground max-w-md">
					Schedule tasks for specific dates to see them here. Use this view to
					plan your upcoming work.
				</p>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{visibleGroups.map((group) => (
				<Card key={group.title} className={group.className}>
					<CardHeader className="pb-2">
						<div className="flex items-center justify-between">
							<CardTitle className="text-base flex items-center gap-2">
								{group.icon}
								{group.title}
								<Badge variant="secondary" className="ml-1">
									{group.tasks.length}
								</Badge>
							</CardTitle>
						</div>
					</CardHeader>
					<CardContent className="pt-0">
						<div className="divide-y divide-border/50">
							{group.tasks.map((task) => (
								<TaskRow
									key={task.id}
									task={task}
									onTaskClick={onTaskClick}
									onToggleComplete={toggleComplete}
								/>
							))}
						</div>
					</CardContent>
				</Card>
			))}

			{/* Show message if tasks exist but none are scheduled */}
			{upcomingTasks.length > 0 && visibleGroups.length === 0 && (
				<div className="flex flex-col items-center justify-center py-16 text-center">
					<Clock className="h-16 w-16 text-muted-foreground/50 mb-4" />
					<h3 className="text-lg font-semibold mb-2">No Dates Set</h3>
					<p className="text-muted-foreground max-w-md">
						You have {upcomingTasks.length} upcoming task
						{upcomingTasks.length !== 1 ? "s" : ""}, but none have scheduled
						dates yet. Set dates to organize them in the calendar view.
					</p>
				</div>
			)}
		</div>
	);
}
