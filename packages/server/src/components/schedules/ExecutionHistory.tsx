/**
 * ExecutionHistory - Display execution history for a schedule
 *
 * Shows a table of schedule runs with:
 * - Time (relative using date-fns)
 * - Status with colored badge
 * - Duration
 * - Attempt number
 * - Thread link
 * - Error tooltip for failed runs
 */

import type { ScheduleRun } from "@remy/core";
import { formatDistanceToNow } from "date-fns";
import { ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface ExecutionHistoryProps {
	runs: ScheduleRun[];
}

const getStatusVariant = (
	status: ScheduleRun["status"],
): "default" | "secondary" | "destructive" => {
	switch (status) {
		case "completed":
			return "default";
		case "running":
			return "secondary";
		case "failed":
		case "timed_out":
			return "destructive";
		default:
			return "secondary";
	}
};

const formatDuration = (durationMs: number | null): string => {
	if (durationMs === null) return "-";
	if (durationMs < 1000) return `${durationMs}ms`;
	if (durationMs < 60000) return `${(durationMs / 1000).toFixed(1)}s`;
	const minutes = Math.floor(durationMs / 60000);
	const seconds = Math.floor((durationMs % 60000) / 1000);
	return `${minutes}m ${seconds}s`;
};

export function ExecutionHistory({ runs }: ExecutionHistoryProps) {
	// Empty state
	if (runs.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center h-64 text-center">
				<p className="text-muted-foreground text-lg font-medium">
					No execution history yet
				</p>
				<p className="text-muted-foreground text-sm">
					This schedule hasn't run yet
				</p>
			</div>
		);
	}

	return (
		<div className="rounded-md border">
			<table className="w-full">
				<thead>
					<tr className="border-b bg-muted/50">
						<th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">
							Time
						</th>
						<th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">
							Status
						</th>
						<th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">
							Duration
						</th>
						<th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">
							Attempt
						</th>
						<th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">
							Output
						</th>
					</tr>
				</thead>
				<tbody>
					{runs.map((run) => (
						<tr key={run.id} className="border-b last:border-0 hover:bg-muted/50">
							<td className="p-4 align-middle">
								<div className="text-sm">
									{formatDistanceToNow(new Date(run.startedAt), {
										addSuffix: true,
									})}
								</div>
								<div className="text-xs text-muted-foreground">
									{new Date(run.startedAt).toLocaleString()}
								</div>
							</td>
							<td className="p-4 align-middle">
								{run.status === "failed" || run.status === "timed_out" ? (
									<Tooltip>
										<TooltipTrigger asChild>
											<div className="cursor-help">
												<Badge variant={getStatusVariant(run.status)}>
													{run.status}
												</Badge>
											</div>
										</TooltipTrigger>
										<TooltipContent className="max-w-md">
											<div className="space-y-1">
												{run.errorType && (
													<p className="font-medium">{run.errorType}</p>
												)}
												{run.errorMessage && (
													<p className="text-xs">{run.errorMessage}</p>
												)}
											</div>
										</TooltipContent>
									</Tooltip>
								) : (
									<Badge variant={getStatusVariant(run.status)}>
										{run.status}
									</Badge>
								)}
							</td>
							<td className="p-4 align-middle text-sm">
								{formatDuration(run.durationMs)}
							</td>
							<td className="p-4 align-middle text-sm">
								{run.attemptNumber > 1 ? (
									<span className="text-muted-foreground">
										#{run.attemptNumber}
										{run.retryOfRunId && " (retry)"}
									</span>
								) : (
									<span className="text-muted-foreground">#1</span>
								)}
							</td>
							<td className="p-4 align-middle">
								{run.execution === "agent" ? (
									run.threadId ? (
										<Link
											to="/threads/$threadId"
											params={{ threadId: run.threadId }}
											className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
										>
											View thread
											<ExternalLink className="h-3 w-3" />
										</Link>
									) : (
										<span className="text-sm text-muted-foreground">-</span>
									)
								) : run.result ? (
									<Tooltip>
										<TooltipTrigger asChild>
											<div className="cursor-help">
												<code className="text-xs bg-muted px-2 py-1 rounded">
													{run.result.length > 50
														? `${run.result.substring(0, 50)}...`
														: run.result}
												</code>
											</div>
										</TooltipTrigger>
										<TooltipContent className="max-w-md">
											<pre className="text-xs whitespace-pre-wrap max-h-60 overflow-auto">
												{run.result}
											</pre>
										</TooltipContent>
									</Tooltip>
								) : (
									<span className="text-sm text-muted-foreground">-</span>
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
