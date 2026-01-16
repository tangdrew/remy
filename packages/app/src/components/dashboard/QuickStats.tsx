/**
 * QuickStats - Dashboard statistics row
 *
 * Features:
 * - Shows 3 key metrics: Tasks Today, Pending Approvals, Workers Status
 * - Uses useTasks, useApprovals, useWorkers hooks for real-time data
 * - Categorizes tasks using same logic as TodayView (overdue, committed, scheduled)
 * - Click handlers navigate to respective pages using TanStack Router
 * - Responsive grid layout
 */

import { useNavigate } from "@tanstack/react-router";
import { isPast, isToday } from "date-fns";
import { CheckCircle, Clock, Users } from "lucide-react";
import { useMemo } from "react";
import { useApprovals } from "@/hooks/use-approvals";
import { useTasks } from "@/hooks/use-tasks";
import { useWorkers } from "@/hooks/use-workers";
import { StatCard } from "./StatCard";

export function QuickStats() {
	const navigate = useNavigate();
	const { tasks } = useTasks();
	const { pendingApprovals } = useApprovals();
	const { workers } = useWorkers();

	// Categorize tasks using TodayView logic
	const todayTasksCount = useMemo(() => {
		let count = 0;
		tasks.forEach((task) => {
			// Skip completed tasks
			if (task.completed) return;

			// Count overdue tasks (dueDate in past, not today)
			if (task.dueDate && isPast(task.dueDate) && !isToday(task.dueDate)) {
				count++;
				return;
			}

			// Count committed tasks (status='today')
			if (task.status === "today") {
				count++;
				return;
			}

			// Count scheduled tasks (scheduledAt=today)
			if (task.scheduledAt && isToday(task.scheduledAt)) {
				count++;
			}
		});
		return count;
	}, [tasks]);

	// Check if any tasks are overdue for warning variant
	const hasOverdueTasks = useMemo(() => {
		return tasks.some(
			(task) =>
				!task.completed &&
				task.dueDate &&
				isPast(task.dueDate) &&
				!isToday(task.dueDate),
		);
	}, [tasks]);

	// Worker statistics
	const { onlineCount, toolCount } = useMemo(() => {
		const online = workers.filter((w) => w.status === "online").length;
		const tools = workers.reduce((sum, w) => sum + (w.tools?.length || 0), 0);
		return { onlineCount: online, toolCount: tools };
	}, [workers]);

	return (
		<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
			<StatCard
				icon={Clock}
				title="Tasks Today"
				value={todayTasksCount}
				subtitle={
					hasOverdueTasks
						? "Includes overdue tasks"
						: todayTasksCount === 1
							? "1 task"
							: `${todayTasksCount} tasks`
				}
				variant={hasOverdueTasks ? "warning" : "default"}
				onClick={() =>
					navigate({ to: "/tasks/$view", params: { view: "today" } })
				}
			/>

			<StatCard
				icon={CheckCircle}
				title="Pending Approvals"
				value={pendingApprovals.length}
				subtitle={
					pendingApprovals.length === 1
						? "1 approval needed"
						: `${pendingApprovals.length} approvals needed`
				}
				variant={pendingApprovals.length > 0 ? "warning" : "default"}
				onClick={() =>
					navigate({ to: "/approvals", search: { status: "pending" } })
				}
			/>

			<StatCard
				icon={Users}
				title="Workers"
				value={onlineCount}
				subtitle={`${toolCount} tool${toolCount !== 1 ? "s" : ""} available`}
				variant={onlineCount > 0 ? "success" : "default"}
				onClick={() => navigate({ to: "/workers" })}
			/>
		</div>
	);
}
