/**
 * RunHistoryTable - Display schedule run history
 */

import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { ScheduleRun, ScheduleRunStatus } from "@/types/schedule";

interface RunHistoryTableProps {
	runs: ScheduleRun[];
}

export function RunHistoryTable({ runs }: RunHistoryTableProps) {
	if (runs.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center py-8 text-center">
				<p className="text-sm text-muted-foreground">No runs yet</p>
				<p className="text-xs text-muted-foreground mt-1">
					Schedule will run according to its cron expression
				</p>
			</div>
		);
	}

	const getStatusColor = (status: ScheduleRunStatus) => {
		switch (status) {
			case "completed":
				return "bg-green-500/10 text-green-500 border-green-500/20";
			case "failed":
				return "bg-red-500/10 text-red-500 border-red-500/20";
			case "running":
				return "bg-blue-500/10 text-blue-500 border-blue-500/20";
			case "pending":
				return "bg-gray-500/10 text-gray-500 border-gray-500/20";
			case "cancelled":
				return "bg-gray-400/10 text-gray-400 border-gray-400/20";
		}
	};

	const getDuration = (run: ScheduleRun): string => {
		if (run.durationMs) {
			const seconds = Math.floor(run.durationMs / 1000);
			if (seconds < 60) return `${seconds}s`;
			const minutes = Math.floor(seconds / 60);
			return `${minutes}m ${seconds % 60}s`;
		}
		if (!run.completedAt) return "—";
		const durationMs = run.completedAt.getTime() - run.startedAt.getTime();
		const seconds = Math.floor(durationMs / 1000);
		if (seconds < 60) return `${seconds}s`;
		const minutes = Math.floor(seconds / 60);
		return `${minutes}m ${seconds % 60}s`;
	};

	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>Started</TableHead>
					<TableHead>Status</TableHead>
					<TableHead>Duration</TableHead>
					<TableHead>Thread</TableHead>
					<TableHead>Error</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{runs.map((run) => (
					<TableRow key={run.id}>
						<TableCell className="text-sm">
							{format(run.startedAt, "MMM d, yyyy h:mm a")}
						</TableCell>
						<TableCell>
							<Badge variant="outline" className={getStatusColor(run.status)}>
								{run.status}
							</Badge>
						</TableCell>
						<TableCell className="text-sm text-muted-foreground">
							{getDuration(run)}
						</TableCell>
						<TableCell className="text-sm">
							{run.threadId ? (
								<span className="font-mono text-xs">{run.threadId}</span>
							) : (
								<span className="text-muted-foreground">—</span>
							)}
						</TableCell>
						<TableCell className="text-sm text-red-500 max-w-xs truncate">
							{run.errorMessage || "—"}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
