import { createFileRoute } from "@tanstack/react-router";
import { ScheduleCard } from "@/components/schedules/ScheduleCard";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/schedules/")({
	component: SchedulesPage,
});

interface Schedule {
	id: string;
	name: string;
	cron: string;
	enabled: boolean;
}

function SchedulesPage() {
	const schedules: Schedule[] = []; // TODO: useSchedules hook

	return (
		<div className="p-6">
			<div className="flex items-center justify-between mb-6">
				<h1 className="text-2xl font-bold">Schedules</h1>
				<Button>Create Schedule</Button>
			</div>
			<div className="space-y-4">
				{schedules.map((schedule) => (
					<ScheduleCard key={schedule.id} schedule={schedule} />
				))}
			</div>
			{schedules.length === 0 && (
				<p className="text-muted-foreground">No schedules configured</p>
			)}
		</div>
	);
}
