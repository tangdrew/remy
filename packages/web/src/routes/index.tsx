/**
 * Index route - Focus Hub Dashboard
 * 
 * The main landing page for Remy, designed to surface what's most important
 * and actionable right now. Shows the single most important task prominently,
 * followed by "up next" items, and quick access to key areas.
 * 
 * Uses client-only rendering because TanStack DB hooks don't support SSR.
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
	Calendar,
	MessageSquare,
	Users,
	Inbox,
	AlertTriangle,
	CheckCircle2,
	ArrowRight,
	ListTodo,
} from "lucide-react";
import { useTasks } from "@/store";
import { getFocusTasks, getTaskCounts, formatDueDate, isOverdue, isDueToday } from "@/lib/task-utils";
import { FocusTaskCard, FocusEmptyState } from "@/components/tasks/FocusTaskCard";
import { TaskDetailModal } from "@/components/tasks/TaskDetailModal";
import type { TaskState } from "@remy/core/state/schema";
import { cn } from "@/lib/utils";
import { updateTask } from "@/lib/hub-client";
import { TaskStatus } from "@remy/core";

export const Route = createFileRoute("/")({
	component: IndexRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function IndexRoute() {
	const allTasks = useTasks();
	const [selectedTask, setSelectedTask] = useState<TaskState | null>(null);
	const [isModalOpen, setIsModalOpen] = useState(false);

	// Get focus-sorted tasks (top task + next 4)
	const focusTasks = useMemo(() => getFocusTasks(allTasks, { limit: 5 }), [allTasks]);
	const topTask = focusTasks[0] ?? null;
	const upNextTasks = focusTasks.slice(1, 5);

	// Get counts for status indicators
	const counts = useMemo(() => getTaskCounts(allTasks), [allTasks]);

	const handleEditTask = (task: TaskState) => {
		setSelectedTask(task);
		setIsModalOpen(true);
	};

	const handleModalClose = (open: boolean) => {
		setIsModalOpen(open);
		if (!open) {
			// Clear selection after animation completes
			setTimeout(() => setSelectedTask(null), 200);
		}
	};

	return (
		<div className="flex-1 overflow-auto">
			<div className="max-w-4xl mx-auto p-6 md:p-8 space-y-8">
				{/* Header */}
				<div className="space-y-1">
					<h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
					<p className="text-sm text-muted-foreground">
						{getGreeting()}, here's what needs your attention.
					</p>
				</div>

				{/* Status Bar - Quick counts */}
				<div className="flex flex-wrap gap-3">
					{counts.overdue > 0 && (
						<StatusBadge
							icon={AlertTriangle}
							label="Overdue"
							count={counts.overdue}
							variant="destructive"
							to="/tasks/today"
						/>
					)}
					{counts.dueToday > 0 && (
						<StatusBadge
							icon={Calendar}
							label="Due today"
							count={counts.dueToday}
							variant="warning"
							to="/tasks/today"
						/>
					)}
					{counts.inbox > 0 && (
						<StatusBadge
							icon={Inbox}
							label="Inbox"
							count={counts.inbox}
							variant="default"
							to="/tasks/inbox"
						/>
					)}
					{counts.inProgress > 0 && (
						<StatusBadge
							icon={ListTodo}
							label="In progress"
							count={counts.inProgress}
							variant="primary"
							to="/tasks/today"
						/>
					)}
					{counts.overdue === 0 && counts.dueToday === 0 && counts.inbox === 0 && (
						<StatusBadge
							icon={CheckCircle2}
							label="All clear"
							variant="success"
						/>
					)}
				</div>

				{/* Focus Now - The most important task */}
				<section>
					{topTask ? (
						<FocusTaskCard task={topTask} onEdit={handleEditTask} />
					) : (
						<FocusEmptyState />
					)}
				</section>

				{/* Up Next - Next 4 tasks */}
				{upNextTasks.length > 0 && (
					<section className="space-y-3">
						<div className="flex items-center justify-between">
							<h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
								Up Next
							</h2>
							<Link
								to="/tasks/today"
								className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
							>
								View all
								<ArrowRight className="w-3 h-3" />
							</Link>
						</div>
						<div className="space-y-1">
							{upNextTasks.map((task) => (
								<UpNextItem key={task.id} task={task} onEdit={handleEditTask} />
							))}
						</div>
					</section>
				)}

				{/* Quick Links */}
				<section className="space-y-3 pt-4 border-t border-border/40">
					<h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
						Quick Access
					</h2>
					<div className="grid grid-cols-2 md:grid-cols-4 gap-3">
						<QuickLinkCard
							to="/threads"
							icon={MessageSquare}
							title="Threads"
						/>
						<QuickLinkCard
							to="/tasks/matrix"
							icon={ListTodo}
							title="Task Matrix"
						/>
						<QuickLinkCard
							to="/schedules"
							icon={Calendar}
							title="Schedules"
						/>
						<QuickLinkCard
							to="/workers"
							icon={Users}
							title="Workers"
						/>
					</div>
				</section>
			</div>

			{/* Task Detail Modal */}
			<TaskDetailModal
				task={selectedTask}
				open={isModalOpen}
				onOpenChange={handleModalClose}
			/>
		</div>
	);
}

/**
 * Get a time-appropriate greeting
 */
function getGreeting(): string {
	const hour = new Date().getHours();
	if (hour < 12) return "Good morning";
	if (hour < 17) return "Good afternoon";
	return "Good evening";
}

/**
 * Status badge for quick counts
 */
interface StatusBadgeProps {
	icon: React.ComponentType<{ className?: string }>;
	label: string;
	count?: number;
	variant: "default" | "destructive" | "warning" | "success" | "primary";
	to?: string;
}

function StatusBadge({ icon: Icon, label, count, variant, to }: StatusBadgeProps) {
	const variantStyles = {
		default: "bg-muted/50 text-muted-foreground hover:bg-muted",
		destructive: "bg-red-500/10 text-red-500 hover:bg-red-500/20",
		warning: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-500 hover:bg-yellow-500/20",
		success: "bg-green-500/10 text-green-600 dark:text-green-500",
		primary: "bg-primary/10 text-primary hover:bg-primary/20",
	};

	const content = (
		<div
			className={cn(
				"inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
				variantStyles[variant],
				to && "cursor-pointer"
			)}
		>
			<Icon className="w-3.5 h-3.5" />
			<span>{label}</span>
			{count !== undefined && (
				<span className="ml-0.5 font-semibold">{count}</span>
			)}
		</div>
	);

	if (to) {
		return <Link to={to}>{content}</Link>;
	}

	return content;
}

/**
 * Compact task item for "Up Next" section
 */
function UpNextItem({ task, onEdit }: { task: TaskState; onEdit?: (task: TaskState) => void }) {
	const overdue = isOverdue(task.due_at);
	const dueToday = isDueToday(task.due_at);
	const dueDateFormatted = task.due_at ? formatDueDate(task.due_at) : null;

	const handleComplete = async (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		try {
			await updateTask(task.id, { status: "done" as TaskStatus });
		} catch (err) {
			console.error("Failed to complete task:", err);
		}
	};

	const handleClick = () => {
		onEdit?.(task);
	};

	return (
		<div
			className="group flex items-center gap-3 py-2 px-3 -mx-3 rounded-lg hover:bg-accent/50 transition-colors w-full"
		>
			{/* Checkbox */}
			<button
				type="button"
				onClick={handleComplete}
				className="w-4 h-4 rounded border border-muted-foreground/40 flex items-center justify-center shrink-0 hover:border-primary hover:bg-primary/10 transition-colors"
			>
				<CheckCircle2 className="w-3 h-3 opacity-0 group-hover:opacity-30" />
			</button>

			{/* Task info - clickable to edit */}
			<button
				type="button"
				onClick={handleClick}
				className="flex-1 min-w-0 text-left"
			>
				<span className="text-sm truncate block">{task.title}</span>
			</button>

			{/* Due date */}
			{dueDateFormatted && (
				<span
					className={cn(
						"text-xs shrink-0",
						overdue && "text-red-500 font-medium",
						dueToday && !overdue && "text-yellow-500",
						!overdue && !dueToday && "text-muted-foreground"
					)}
				>
					{dueDateFormatted}
				</span>
			)}

			{/* Priority indicator */}
			{task.priority >= 2 && (
				<div
					className={cn(
						"w-1.5 h-1.5 rounded-full shrink-0",
						task.priority >= 3 ? "bg-red-500" : "bg-yellow-500"
					)}
				/>
			)}
		</div>
	);
}

/**
 * Compact quick link card
 */
interface QuickLinkCardProps {
	to: string;
	icon: React.ComponentType<{ className?: string }>;
	title: string;
}

function QuickLinkCard({ to, icon: Icon, title }: QuickLinkCardProps) {
	return (
		<Link
			to={to}
			className="group flex items-center gap-3 p-4 rounded-lg border border-border/40 bg-card/30 hover:bg-card/50 hover:border-border/60 transition-all"
		>
			<div className="p-2 rounded-md bg-primary/10 group-hover:bg-primary/20 transition-colors">
				<Icon className="w-4 h-4 text-primary" />
			</div>
			<span className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">
				{title}
			</span>
		</Link>
	);
}
