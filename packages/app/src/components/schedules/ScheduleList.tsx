/**
 * ScheduleList - Display list of schedules
 */

import type { Schedule, ScheduleRun } from "@/types/schedule";
import { ScheduleCard } from "./ScheduleCard";

interface ScheduleListProps {
	schedules: Schedule[];
	runs: ScheduleRun[];
	onScheduleClick: (schedule: Schedule) => void;
	onToggleEnabled: (scheduleId: string) => void;
	onDelete: (scheduleId: string) => void;
}

export function ScheduleList({
	schedules,
	runs,
	onScheduleClick,
	onToggleEnabled,
	onDelete,
}: ScheduleListProps) {
	if (schedules.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center py-12 text-center">
				<p className="text-sm text-muted-foreground">No schedules yet</p>
				<p className="text-xs text-muted-foreground mt-1">
					Create a schedule to automate task creation
				</p>
			</div>
		);
	}

	return (
		<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
			{schedules.map((schedule) => {
				const scheduleRuns = runs.filter((r) => r.scheduleId === schedule.id);
				const lastRun = scheduleRuns[0]; // Already sorted by most recent

				return (
					<ScheduleCard
						key={schedule.id}
						schedule={schedule}
						lastRun={lastRun}
						onClick={() => onScheduleClick(schedule)}
						onToggleEnabled={() => onToggleEnabled(schedule.id)}
						onDelete={() => onDelete(schedule.id)}
					/>
				);
			})}
		</div>
	);
}
