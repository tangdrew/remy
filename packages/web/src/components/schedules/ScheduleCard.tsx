import { Clock } from "lucide-react";

interface Schedule {
	id: string;
	name: string;
	cron: string;
	enabled: boolean;
}

export function ScheduleCard({ schedule }: { schedule: Schedule }) {
	return (
		<div className="border rounded-lg p-4 flex items-center gap-4">
			<Clock className="w-5 h-5" />
			<div className="flex-1">
				<p className="font-medium">{schedule.name}</p>
				<p className="text-sm text-muted-foreground font-mono">
					{schedule.cron}
				</p>
			</div>
			<span
				className={
					schedule.enabled
						? "text-green-500 text-sm"
						: "text-muted-foreground text-sm"
				}
			>
				{schedule.enabled ? "Active" : "Paused"}
			</span>
		</div>
	);
}
