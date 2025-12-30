/**
 * Schedule Detail Route - Individual schedule detail view
 * Shows the full details for a specific schedule with tabs:
 * - Overview (config & stats)
 * - Execution History
 * - Config (detailed settings)
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import type { Schedule, ScheduleRun } from "@remy/core";
import {
	Calendar,
	Clock,
	Edit,
	Play,
	Settings,
	Trash2,
	TrendingUp,
} from "lucide-react";
import { AppLayout } from "../../components/AppLayout";
import { Header } from "../../components/Header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/ui/tabs";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { ExecutionHistory } from "@/components/schedules/ExecutionHistory";
import { ScheduleStatistics } from "@/components/schedules/ScheduleStatistics";
import { ScheduleDeleteConfirm } from "@/components/schedules/ScheduleDeleteConfirm";
import { ScheduleForm } from "@/components/schedules/ScheduleForm";
import { TemplateVariableDocs } from "@/components/schedules/TemplateVariableDocs";
import {
	fetchSchedule,
	fetchScheduleRuns,
	triggerSchedule,
	updateSchedule,
	deleteSchedule,
} from "@/lib/hub-client";

export const Route = createFileRoute("/schedules/$id")({
	component: ScheduleDetailRoute,
});

function ScheduleDetailRoute() {
	const params = Route.useParams();
	const id = params.id;
	const navigate = useNavigate();
	const [schedule, setSchedule] = useState<Schedule | null>(null);
	const [runs, setRuns] = useState<ScheduleRun[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [showEditDialog, setShowEditDialog] = useState(false);
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [triggering, setTriggering] = useState(false);

	// Load schedule and runs
	const loadData = useCallback(async () => {
		try {
			setLoading(true);
			setError(null);
			const [scheduleData, runsData] = await Promise.all([
				fetchSchedule(id),
				fetchScheduleRuns(id),
			]);
			setSchedule(scheduleData);
			setRuns(runsData);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to fetch schedule details",
			);
			console.error("Error fetching schedule details:", err);
		} finally {
			setLoading(false);
		}
	}, [id]);

	useEffect(() => {
		loadData();
	}, [loadData]);

	const handleEdit = useCallback(
		async (data: Parameters<typeof updateSchedule>[1]) => {
			if (!schedule) return;

			try {
				const updated = await updateSchedule(id, data);
				setSchedule(updated);
				setShowEditDialog(false);
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to update schedule",
				);
				console.error("Error updating schedule:", err);
			}
		},
		[id, schedule],
	);

	const handleDelete = useCallback(async () => {
		try {
			await deleteSchedule(id);
			// Navigate back to schedules list
			navigate({ to: "/schedules" });
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to delete schedule",
			);
			console.error("Error deleting schedule:", err);
		}
	}, [id, navigate]);

	const handleTrigger = useCallback(async () => {
		try {
			setTriggering(true);
			await triggerSchedule(id);
			// Reload data to show the new run
			await loadData();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to trigger schedule",
			);
			console.error("Error triggering schedule:", err);
		} finally {
			setTriggering(false);
		}
	}, [id, loadData]);

	const formatDateTime = (date: Date | null): string => {
		if (!date) return "Never";
		return new Date(date).toLocaleString();
	};

	// Loading state
	if (loading) {
		return (
			<AppLayout>
				<Header className="bg-background/80 backdrop-blur border-b border-border/40" />
				<div className="flex-1 flex items-center justify-center">
					<p className="text-muted-foreground">Loading schedule...</p>
				</div>
			</AppLayout>
		);
	}

	// Error state
	if (error || !schedule) {
		return (
			<AppLayout>
				<Header className="bg-background/80 backdrop-blur border-b border-border/40" />
				<div className="flex-1 flex items-center justify-center">
					<p className="text-destructive">Error: {error ?? "Schedule not found"}</p>
				</div>
			</AppLayout>
		);
	}

	return (
		<AppLayout>
			<Header className="bg-background/80 backdrop-blur border-b border-border/40" />

			{/* Main Content */}
			<div className="flex-1 flex flex-col overflow-hidden p-6">
				{/* Header */}
				<div className="mb-6">
					<div className="flex items-start justify-between mb-2">
						<div className="flex-1">
							<h1 className="text-3xl font-bold flex items-center gap-3">
								{schedule.name}
								<Badge variant={schedule.enabled ? "default" : "secondary"}>
									{schedule.enabled ? "Enabled" : "Disabled"}
								</Badge>
								<Badge variant="outline">
									{schedule.execution === "function" ? "Function" : "Agent"}
								</Badge>
							</h1>
							<p className="text-sm text-muted-foreground font-mono mt-1">
								{schedule.type === "recurring" ? schedule.cron : `Runs once at ${new Date(schedule.runAt).toLocaleString()}`}
							</p>
						</div>
						<div className="flex gap-2">
							<Button
								variant="outline"
								size="sm"
								onClick={handleTrigger}
								disabled={triggering}
							>
								<Play className="h-4 w-4 mr-2" />
								{triggering ? "Running..." : "Run Now"}
							</Button>
							<Button
								variant="outline"
								size="sm"
								onClick={() => setShowEditDialog(true)}
							>
								<Edit className="h-4 w-4 mr-2" />
								Edit
							</Button>
							<Button
								variant="outline"
								size="sm"
								onClick={() => setShowDeleteDialog(true)}
							>
								<Trash2 className="h-4 w-4 mr-2" />
								Delete
							</Button>
						</div>
					</div>

					{/* Quick Stats */}
					<div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
						<div className="flex items-center gap-2 text-sm">
							<Clock className="text-muted-foreground h-4 w-4" />
							<div>
								<p className="text-muted-foreground text-xs">Next run</p>
								<p className="font-medium">{formatDateTime(schedule.nextRunAt)}</p>
							</div>
						</div>
						<div className="flex items-center gap-2 text-sm">
							<Calendar className="text-muted-foreground h-4 w-4" />
							<div>
								<p className="text-muted-foreground text-xs">Last run</p>
								<p className="font-medium">{formatDateTime(schedule.lastRunAt)}</p>
							</div>
						</div>
					</div>
				</div>

				{/* Tabs */}
				<Tabs defaultValue="overview" className="flex-1 flex flex-col">
					<TabsList>
						<TabsTrigger value="overview">
							<TrendingUp className="h-4 w-4 mr-2" />
							Overview
						</TabsTrigger>
						<TabsTrigger value="history">
							<Clock className="h-4 w-4 mr-2" />
							Execution History
						</TabsTrigger>
						<TabsTrigger value="config">
							<Settings className="h-4 w-4 mr-2" />
							Config
						</TabsTrigger>
					</TabsList>

					<TabsContent value="overview" className="flex-1 space-y-6 overflow-auto">
						{/* Statistics */}
						<div>
							<h2 className="text-lg font-semibold mb-4">Statistics</h2>
							<ScheduleStatistics runs={runs} />
						</div>

						{/* Execution Details */}
						<div>
							<h2 className="text-lg font-semibold mb-2">
								{schedule.execution === "agent" ? "Prompt" : "Function"}
							</h2>
							<div className="border rounded-md p-4 bg-muted/50">
								{schedule.execution === "agent" ? (
									<pre className="text-sm whitespace-pre-wrap font-mono">
										{schedule.prompt}
									</pre>
								) : (
									<div className="space-y-2">
										<div>
											<p className="text-xs text-muted-foreground">Function</p>
											<p className="text-sm font-mono">{schedule.function}</p>
										</div>
										{schedule.config && (
											<div>
												<p className="text-xs text-muted-foreground">
													Configuration
												</p>
												<pre className="text-sm whitespace-pre-wrap font-mono bg-background p-2 rounded mt-1">
													{JSON.stringify(schedule.config, null, 2)}
												</pre>
											</div>
										)}
									</div>
								)}
							</div>
						</div>

						{/* Recent Runs */}
						<div>
							<h2 className="text-lg font-semibold mb-4">Recent Runs</h2>
							<ExecutionHistory runs={runs.slice(0, 5)} />
						</div>
					</TabsContent>

					<TabsContent value="history" className="flex-1 overflow-auto">
						<ExecutionHistory runs={runs} />
					</TabsContent>

					<TabsContent value="config" className="flex-1 space-y-6 overflow-auto">
						{/* General Settings */}
						<div>
							<h2 className="text-lg font-semibold mb-4">General Settings</h2>
							<div className="space-y-3 border rounded-md p-4">
								<div>
									<p className="text-sm font-medium">Name</p>
									<p className="text-sm text-muted-foreground">{schedule.name}</p>
								</div>
								<div>
									<p className="text-sm font-medium">
										{schedule.type === "recurring" ? "Cron Expression" : "Run At"}
									</p>
									<p className="text-sm text-muted-foreground font-mono">
										{schedule.type === "recurring" ? schedule.cron : new Date(schedule.runAt).toLocaleString()}
									</p>
								</div>
								<div>
									<p className="text-sm font-medium">Enabled</p>
									<p className="text-sm text-muted-foreground">
										{schedule.enabled ? "Yes" : "No"}
									</p>
								</div>
								<div>
									<p className="text-sm font-medium">Timezone</p>
									<p className="text-sm text-muted-foreground">
										{schedule.timezone}
									</p>
								</div>
							</div>
						</div>

						{/* Execution-specific Settings */}
						{schedule.execution === "agent" ? (
							<div>
								<h2 className="text-lg font-semibold mb-4">Thread Settings</h2>
								<div className="space-y-3 border rounded-md p-4">
									<div>
										<p className="text-sm font-medium">Title Template</p>
										<p className="text-sm text-muted-foreground">
											{schedule.threadTitleTemplate || "None"}
										</p>
									</div>
									<div>
										<p className="text-sm font-medium">Allowed Tools</p>
										<p className="text-sm text-muted-foreground">
											{schedule.allowedTools.length > 0
												? schedule.allowedTools.join(", ")
												: "All tools"}
										</p>
									</div>
								</div>
							</div>
						) : (
							<div>
								<h2 className="text-lg font-semibold mb-4">Function Details</h2>
								<div className="space-y-3 border rounded-md p-4">
									<div>
										<p className="text-sm font-medium">Function Name</p>
										<p className="text-sm text-muted-foreground font-mono">
											{schedule.function}
										</p>
									</div>
									{schedule.config && (
										<div>
											<p className="text-sm font-medium">Configuration</p>
											<pre className="text-sm text-muted-foreground font-mono bg-background p-2 rounded mt-1">
												{JSON.stringify(schedule.config, null, 2)}
											</pre>
										</div>
									)}
								</div>
							</div>
						)}

						{/* Retry Settings */}
						<div>
							<h2 className="text-lg font-semibold mb-4">Retry Settings</h2>
							<div className="space-y-3 border rounded-md p-4">
								<div>
									<p className="text-sm font-medium">Retry Enabled</p>
									<p className="text-sm text-muted-foreground">
										{schedule.retryEnabled ? "Yes" : "No"}
									</p>
								</div>
								{schedule.retryEnabled && (
									<>
										<div>
											<p className="text-sm font-medium">Max Retries</p>
											<p className="text-sm text-muted-foreground">
												{schedule.maxRetries}
											</p>
										</div>
										<div>
											<p className="text-sm font-medium">Retry Delay</p>
											<p className="text-sm text-muted-foreground">
												{schedule.retryDelayMs}ms
											</p>
										</div>
										<div>
											<p className="text-sm font-medium">Backoff Multiplier</p>
											<p className="text-sm text-muted-foreground">
												{schedule.retryBackoffMultiplier}
											</p>
										</div>
									</>
								)}
							</div>
						</div>

						{/* Template Variables Documentation */}
						<div>
							<h2 className="text-lg font-semibold mb-4">Template Variables</h2>
							<TemplateVariableDocs />
						</div>
					</TabsContent>
				</Tabs>
			</div>

			{/* Edit Dialog */}
			<Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
				<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Edit Schedule</DialogTitle>
					</DialogHeader>
					<ScheduleForm
						schedule={schedule}
						onSubmit={handleEdit}
						onCancel={() => setShowEditDialog(false)}
					/>
				</DialogContent>
			</Dialog>

			{/* Delete Confirmation */}
			<ScheduleDeleteConfirm
				open={showDeleteDialog}
				scheduleName={schedule.name}
				onOpenChange={setShowDeleteDialog}
				onConfirm={handleDelete}
			/>
		</AppLayout>
	);
}
