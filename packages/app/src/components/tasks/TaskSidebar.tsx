/**
 * TaskSidebar - Navigation sidebar for task management views
 *
 * Provides GTD-style navigation with task counts:
 * - Inbox: Unprocessed tasks needing categorization
 * - Today: Tasks committed for today
 * - Upcoming: Scheduled for future dates
 * - Anytime: Available tasks without time commitment
 * - Someday: Deferred for later review
 * - Waiting: Blocked tasks
 * - Logbook: Completed tasks history
 */

import {
	Archive,
	BookOpen,
	Calendar,
	Clock,
	Inbox,
	Layers,
	Star,
} from "lucide-react";
import { useMemo } from "react";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/utils";
import type { TaskStatus } from "@/types/task";

interface NavItem {
	label: string;
	icon: React.ComponentType<{ className?: string }>;
	count: number;
	color: string;
	status: TaskStatus;
}

interface TaskSidebarProps {
	/** Current active view */
	activeView: TaskStatus;
	/** Callback when view changes */
	onViewChange: (view: TaskStatus) => void;
	/** Optional className for container */
	className?: string;
}

export function TaskSidebar({
	activeView,
	onViewChange,
	className,
}: TaskSidebarProps) {
	const { getTasksByStatus } = useTasks();

	// Calculate counts for each view
	const counts = useMemo(() => {
		return {
			inbox: getTasksByStatus("inbox").length,
			today: getTasksByStatus("today").length,
			upcoming: getTasksByStatus("upcoming").length,
			anytime: getTasksByStatus("anytime").length,
			someday: getTasksByStatus("someday").length,
			waiting: getTasksByStatus("waiting").length,
			done: getTasksByStatus("done").length,
		};
	}, [getTasksByStatus]);

	const navItems: NavItem[] = [
		{
			label: "Inbox",
			icon: Inbox,
			count: counts.inbox,
			color: "text-blue-500",
			status: "inbox",
		},
		{
			label: "Today",
			icon: Star,
			count: counts.today,
			color: "text-yellow-500",
			status: "today",
		},
		{
			label: "Upcoming",
			icon: Calendar,
			count: counts.upcoming,
			color: "text-red-500",
			status: "upcoming",
		},
		{
			label: "Anytime",
			icon: Layers,
			count: counts.anytime,
			color: "text-emerald-500",
			status: "anytime",
		},
		{
			label: "Someday",
			icon: Archive,
			count: counts.someday,
			color: "text-amber-500",
			status: "someday",
		},
		{
			label: "Waiting",
			icon: Clock,
			count: counts.waiting,
			color: "text-purple-500",
			status: "waiting",
		},
		{
			label: "Logbook",
			icon: BookOpen,
			count: counts.done,
			color: "text-green-500",
			status: "done",
		},
	];

	return (
		<div
			className={cn(
				"w-[200px] shrink-0 border-r border-border/40 bg-card/10 h-full py-4 flex flex-col gap-1",
				className,
			)}
		>
			{navItems.map((item) => {
				const isActive = activeView === item.status;
				const Icon = item.icon;

				return (
					<button
						key={item.status}
						onClick={() => onViewChange(item.status)}
						type="button"
						className={cn(
							"flex items-center justify-between px-3 py-1.5 mx-2 rounded-md text-sm font-medium transition-colors",
							isActive
								? "bg-accent text-accent-foreground"
								: "text-muted-foreground hover:bg-accent/50 hover:text-accent-foreground",
						)}
					>
						<div className="flex items-center gap-3">
							<Icon className={cn("w-4 h-4", item.color)} />
							<span>{item.label}</span>
						</div>
						{item.count > 0 && (
							<span className="text-xs opacity-60">{item.count}</span>
						)}
					</button>
				);
			})}
		</div>
	);
}
