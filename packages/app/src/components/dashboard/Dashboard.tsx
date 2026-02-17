/**
 * Dashboard - Main dashboard page component
 *
 * Layout:
 * - DashboardHeader (inline): Greeting + date
 * - QuickStats: 3 stat cards row
 * - DashboardTasks: Today's focus task list
 * - Two-column grid: GoalsProgress + HabitsProgress
 * - Two-column grid: RecentThreads + UpcomingSchedules
 */

import { format } from "date-fns";
import { useMemo } from "react";
import { DashboardTasks } from "./DashboardTasks";
import { GoalsProgress } from "./GoalsProgress";
import { HabitsProgress } from "./HabitsProgress";
import { QuickStats } from "./QuickStats";
import { RecentThreads } from "./RecentThreads";
import { UpcomingSchedules } from "./UpcomingSchedules";

/**
 * DashboardHeader - Greeting based on time of day + formatted date
 */
function DashboardHeader() {
	const greeting = useMemo(() => {
		const hour = new Date().getHours();
		if (hour < 12) return "Good morning";
		if (hour < 18) return "Good afternoon";
		return "Good evening";
	}, []);

	const formattedDate = format(new Date(), "EEEE, MMMM d, yyyy");

	return (
		<div className="space-y-1">
			<h1 className="text-2xl md:text-3xl font-bold tracking-tight">
				{greeting}
			</h1>
			<p className="text-sm md:text-base text-muted-foreground">
				{formattedDate}
			</p>
		</div>
	);
}

/**
 * Dashboard - Assembles all dashboard widgets
 */
export function Dashboard() {
	return (
		<div className="space-y-4 p-4 md:space-y-6 md:p-6">
			{/* Header with greeting */}
			<DashboardHeader />

			{/* Quick Stats Row */}
			<QuickStats />

			{/* Today's Focus */}
			<DashboardTasks />

			{/* Two-column grid */}
			<div className="grid gap-6 md:grid-cols-2">
				<GoalsProgress />
				<HabitsProgress />
			</div>

			{/* Second row */}
			<div className="grid gap-6 md:grid-cols-2">
				<RecentThreads />
				<UpcomingSchedules />
			</div>
		</div>
	);
}
