/**
 * UpcomingSchedules - Shows next 3 enabled schedules on dashboard
 *
 * Features:
 * - Displays next 3 enabled schedules sorted by nextRunAt
 * - Shows schedule name and next run time
 * - Links to schedule detail page
 * - Empty state if no enabled schedules
 * - "View all" link to schedules page
 */

import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Calendar, Clock } from "lucide-react";
import { useMemo } from "react";
import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { useSchedules } from "@/hooks/use-schedules";

export function UpcomingSchedules() {
	const { schedules } = useSchedules();

	// Filter enabled schedules, sort by nextRunAt, take first 3
	const upcomingSchedules = useMemo(() => {
		return schedules
			.filter((schedule) => schedule.enabled && schedule.nextRunAt)
			.sort((a, b) => {
				if (!a.nextRunAt) return 1;
				if (!b.nextRunAt) return -1;
				return a.nextRunAt.getTime() - b.nextRunAt.getTime();
			})
			.slice(0, 3);
	}, [schedules]);

	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center gap-2">
					<Calendar className="h-4 w-4 text-muted-foreground" />
					Upcoming Schedules
				</CardTitle>
			</CardHeader>
			<CardContent>
				{upcomingSchedules.length === 0 ? (
					<div className="text-center py-8">
						<Clock className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-50" />
						<p className="text-sm text-muted-foreground mb-4">
							No enabled schedules
						</p>
						<Link
							to="/schedules"
							className="text-sm font-medium text-primary hover:underline"
						>
							Create a schedule →
						</Link>
					</div>
				) : (
					<div className="space-y-0">
						{upcomingSchedules.map((schedule) => (
							<Link
								key={schedule.id}
								to="/schedules/$scheduleId"
								params={{ scheduleId: schedule.id }}
								className="block group"
							>
								<div className="flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-md hover:bg-accent transition-colors">
									<div className="flex-1 min-w-0">
										<h4 className="text-sm font-medium truncate group-hover:text-accent-foreground">
											{schedule.name}
										</h4>
									</div>
									<div className="flex-shrink-0">
										<span className="text-xs text-muted-foreground">
											{schedule.nextRunAt
												? format(schedule.nextRunAt, "MMM d, h:mm a")
												: "Not scheduled"}
										</span>
									</div>
								</div>
								<div className="h-px bg-border/30 last:hidden" />
							</Link>
						))}
					</div>
				)}
			</CardContent>
			{upcomingSchedules.length > 0 && (
				<CardFooter>
					<Link
						to="/schedules"
						className="text-sm text-muted-foreground hover:text-foreground transition-colors"
					>
						View all →
					</Link>
				</CardFooter>
			)}
		</Card>
	);
}
