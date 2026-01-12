/**
 * ScheduleStatistics - Display statistics cards for a schedule
 *
 * Shows:
 * - Success rate
 * - Average duration
 * - Total runs
 * - Failure count
 */

import type { ScheduleRun } from "@remy/core";
import { Activity, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ScheduleStatisticsProps {
	runs: ScheduleRun[];
}

const calculateStats = (runs: ScheduleRun[]) => {
	const totalRuns = runs.length;
	const completedRuns = runs.filter((r) => r.status === "completed");
	const failedRuns = runs.filter(
		(r) => r.status === "failed" || r.status === "timed_out",
	);

	const successRate =
		totalRuns > 0 ? (completedRuns.length / totalRuns) * 100 : 0;

	// Calculate average duration for completed runs only
	const durations = completedRuns
		.map((r) => r.durationMs)
		.filter((d): d is number => d !== null);
	const avgDuration =
		durations.length > 0
			? durations.reduce((a, b) => a + b, 0) / durations.length
			: 0;

	return {
		totalRuns,
		successRate,
		avgDuration,
		failureCount: failedRuns.length,
	};
};

const formatDuration = (durationMs: number): string => {
	if (durationMs === 0) return "N/A";
	if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
	if (durationMs < 60000) return `${(durationMs / 1000).toFixed(1)}s`;
	const minutes = Math.floor(durationMs / 60000);
	const seconds = Math.floor((durationMs % 60000) / 1000);
	return `${minutes}m ${seconds}s`;
};

export function ScheduleStatistics({ runs }: ScheduleStatisticsProps) {
	const stats = calculateStats(runs);

	return (
		<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
			{/* Success Rate */}
			<Card>
				<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
					<CardTitle className="text-sm font-medium">Success Rate</CardTitle>
					<CheckCircle2 className="h-4 w-4 text-muted-foreground" />
				</CardHeader>
				<CardContent>
					<div className="text-2xl font-bold">
						{stats.successRate.toFixed(1)}%
					</div>
					<p className="text-xs text-muted-foreground">
						{runs.filter((r) => r.status === "completed").length} of{" "}
						{stats.totalRuns} runs
					</p>
				</CardContent>
			</Card>

			{/* Average Duration */}
			<Card>
				<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
					<CardTitle className="text-sm font-medium">Avg Duration</CardTitle>
					<Clock className="h-4 w-4 text-muted-foreground" />
				</CardHeader>
				<CardContent>
					<div className="text-2xl font-bold">
						{formatDuration(stats.avgDuration)}
					</div>
					<p className="text-xs text-muted-foreground">
						For completed runs
					</p>
				</CardContent>
			</Card>

			{/* Total Runs */}
			<Card>
				<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
					<CardTitle className="text-sm font-medium">Total Runs</CardTitle>
					<Activity className="h-4 w-4 text-muted-foreground" />
				</CardHeader>
				<CardContent>
					<div className="text-2xl font-bold">{stats.totalRuns}</div>
					<p className="text-xs text-muted-foreground">
						All time executions
					</p>
				</CardContent>
			</Card>

			{/* Failure Count */}
			<Card>
				<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
					<CardTitle className="text-sm font-medium">Failures</CardTitle>
					<AlertCircle className="h-4 w-4 text-muted-foreground" />
				</CardHeader>
				<CardContent>
					<div className="text-2xl font-bold">{stats.failureCount}</div>
					<p className="text-xs text-muted-foreground">
						Failed or timed out
					</p>
				</CardContent>
			</Card>
		</div>
	);
}
