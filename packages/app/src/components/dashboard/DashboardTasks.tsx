/**
 * DashboardTasks - Compact Today's Focus widget for dashboard
 *
 * Features:
 * - Shows overdue, committed, and scheduled tasks for today
 * - Compact display: checkbox, priority dot, title
 * - Limits to ~5 tasks per section with 'View all' link
 * - Reuses task categorization logic from TodayView
 * - Uses useTasks hook for data and toggleComplete
 */

import { Link } from "@tanstack/react-router";
import { isPast, isToday, startOfDay } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, Sun } from "lucide-react";
import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

interface CompactTaskRowProps {
	task: Task;
	onToggleComplete: (taskId: string) => void;
}

function CompactTaskRow({ task, onToggleComplete }: CompactTaskRowProps) {
	const handleCheckboxChange = () => {
		onToggleComplete(task.id);
	};

	return (
		<div
			className={cn(
				"flex items-center gap-2 py-1.5 px-2 rounded hover:bg-muted/50 transition-colors",
				task.completed && "opacity-50",
			)}
		>
			<Checkbox
				checked={task.completed}
				onCheckedChange={handleCheckboxChange}
			/>
			<div
				className={cn(
					"w-1.5 h-1.5 rounded-full flex-shrink-0",
					priorityColors[task.priority],
				)}
			/>
			<Link
				to="/tasks/$view"
				params={{ view: "today" }}
				className="flex-1 min-w-0 text-sm hover:underline cursor-pointer"
			>
				<span className={cn(task.completed && "line-through")}>
					{task.title}
				</span>
			</Link>
		</div>
	);
}

interface TaskSectionProps {
	title: string;
	icon: React.ReactNode;
	tasks: Task[];
	maxTasks?: number;
	onToggleComplete: (taskId: string) => void;
}

function TaskSection({
	title,
	icon,
	tasks,
	maxTasks = 5,
	onToggleComplete,
}: TaskSectionProps) {
	const displayTasks = tasks.slice(0, maxTasks);
	const hasMore = tasks.length > maxTasks;

	if (tasks.length === 0) {
		return null;
	}

	return (
		<div className="space-y-1">
			<div className="flex items-center gap-1.5 px-2 py-1">
				{icon}
				<span className="text-xs font-medium text-muted-foreground">
					{title}
				</span>
				<span className="text-xs text-muted-foreground">({tasks.length})</span>
			</div>
			<div className="space-y-0.5">
				{displayTasks.map((task) => (
					<CompactTaskRow
						key={task.id}
						task={task}
						onToggleComplete={onToggleComplete}
					/>
				))}
			</div>
			{hasMore && (
				<Link
					to="/tasks/$view"
					params={{ view: "today" }}
					className="block px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
				>
					View all {tasks.length} tasks →
				</Link>
			)}
		</div>
	);
}

export function DashboardTasks() {
	const { tasks, toggleComplete } = useTasks();

	// Categorize tasks - include completed tasks that would have shown if incomplete
	const { committedTasks, scheduledTasks, overdueTasks, completedTodayTasks } =
		useMemo(() => {
			const committed: Task[] = [];
			const scheduled: Task[] = [];
			const overdue: Task[] = [];
			const completedToday: Task[] = [];
			const todayStart = startOfDay(new Date());

			tasks.forEach((task) => {
				const wouldBeOverdue =
					task.dueDate && isPast(task.dueDate) && !isToday(task.dueDate);
				const wouldBeScheduled = task.scheduledAt && isToday(task.scheduledAt);

				// Overdue: has dueDate in the past (not today)
				if (wouldBeOverdue && !task.completed) {
					overdue.push(task);
					return;
				}

				// Committed: status = 'today'
				if (!task.completed && task.status === "today") {
					committed.push(task);
					return;
				}

				// Scheduled: scheduledAt = today's date
				if (wouldBeScheduled && !task.completed) {
					scheduled.push(task);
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
						return;
					}

					// If it was scheduled for today
					if (wouldBeScheduled) {
						scheduled.push(task);
						return;
					}

					// Otherwise, add to "Completed Today" section
					completedToday.push(task);
				}
			});

			return {
				committedTasks: committed,
				scheduledTasks: scheduled,
				overdueTasks: overdue,
				completedTodayTasks: completedToday,
			};
		}, [tasks]);

	const hasAnyTasks =
		committedTasks.length > 0 ||
		scheduledTasks.length > 0 ||
		overdueTasks.length > 0 ||
		completedTodayTasks.length > 0;

	return (
		<Card>
			<CardHeader className="pb-3">
				<CardTitle className="text-base flex items-center gap-2">
					<Sun className="h-4 w-4 text-orange-500" />
					Today's Focus
				</CardTitle>
			</CardHeader>
			<CardContent className="pt-0 space-y-3">
				{!hasAnyTasks ? (
					<div className="py-6 text-center text-sm text-muted-foreground">
						No tasks for today. You're all clear!
					</div>
				) : (
					<>
						{/* Overdue Tasks - Show first if any */}
						<TaskSection
							title="Overdue"
							icon={<AlertTriangle className="h-3 w-3 text-red-500" />}
							tasks={overdueTasks}
							onToggleComplete={toggleComplete}
						/>

						{/* Committed Tasks - status='today' */}
						<TaskSection
							title="Committed Today"
							icon={<Sun className="h-3 w-3 text-orange-500" />}
							tasks={committedTasks}
							onToggleComplete={toggleComplete}
						/>

						{/* Scheduled Tasks - scheduledAt=today */}
						<TaskSection
							title="Scheduled Today"
							icon={<Clock className="h-3 w-3 text-blue-500" />}
							tasks={scheduledTasks}
							onToggleComplete={toggleComplete}
						/>

						{/* Completed Today - Other tasks completed today (subtle) */}
						{completedTodayTasks.length > 0 && (
							<div className="space-y-1 opacity-50">
								<div className="flex items-center gap-1.5 px-2 py-1">
									<CheckCircle2 className="h-3 w-3 text-green-500" />
									<span className="text-xs font-medium text-muted-foreground">
										Completed Today
									</span>
									<span className="text-xs text-muted-foreground">
										({completedTodayTasks.length})
									</span>
								</div>
								<div className="space-y-0.5">
									{completedTodayTasks.slice(0, 3).map((task) => (
										<CompactTaskRow
											key={task.id}
											task={task}
											onToggleComplete={toggleComplete}
										/>
									))}
								</div>
								{completedTodayTasks.length > 3 && (
									<Link
										to="/tasks/$view"
										params={{ view: "today" }}
										className="block px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
									>
										+{completedTodayTasks.length - 3} more completed →
									</Link>
								)}
							</div>
						)}

						{/* View all link at bottom */}
						<Link
							to="/tasks/$view"
							params={{ view: "today" }}
							className="block text-center text-sm text-primary hover:underline pt-2 border-t"
						>
							View all tasks →
						</Link>
					</>
				)}
			</CardContent>
		</Card>
	);
}
