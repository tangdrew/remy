/**
 * Schedule detail route - View and edit a specific schedule
 *
 * Following patterns from existing routes:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads schedule and runs data
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useMemo, useState } from "react";
import { RunHistoryTable } from "@/components/schedules/RunHistoryTable";
import {
	ScheduleForm,
	type ScheduleFormData,
} from "@/components/schedules/ScheduleForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSchedules } from "@/hooks";
import { queries, useQuery } from "@/store/zero";
import type {
	Schedule,
	ScheduleRun,
	ScheduleRunStatus,
} from "@/types/schedule";

export const Route = createFileRoute("/schedules/$scheduleId")({
	component: ScheduleDetailPage,
	ssr: false,
	loader: async ({ context, params }) => {
		// Preload schedule and its runs
		context.zero?.run(queries.schedules.byId({ id: params.scheduleId }));
		context.zero?.run(
			queries.scheduleRuns.bySchedule({ scheduleId: params.scheduleId }),
		);
	},
});

function ScheduleDetailPage() {
	const navigate = useNavigate();
	const { scheduleId } = Route.useParams();
	const { updateSchedule, deleteSchedule } = useSchedules();
	const [scheduleRows] = useQuery(queries.schedules.byId({ id: scheduleId }));
	const [runRows] = useQuery(queries.scheduleRuns.bySchedule({ scheduleId }));

	const schedule: Schedule | null = useMemo(() => {
		const row = scheduleRows[0];
		if (!row) return null;

		return {
			id: row.id,
			name: row.name,
			cron: row.cron,
			prompt: row.prompt,
			timezone: row.timezone || undefined,
			enabled: row.enabled ?? true,
			type: (row.type as Schedule["type"]) || undefined,
			execution: (row.execution as Schedule["execution"]) || undefined,
			threadTitleTemplate: row.thread_title_template || undefined,
			allowedTools: row.allowed_tools as string[] | undefined,
			function: row.function || undefined,
			functionConfig: row.function_config as
				| Record<string, unknown>
				| undefined,
			retryEnabled: row.retry_enabled || undefined,
			maxRetries: row.max_retries || undefined,
			retryDelayMs: row.retry_delay_ms || undefined,
			retryBackoffMultiplier: row.retry_backoff_multiplier || undefined,
			lastRunAt: row.last_run_at ? new Date(row.last_run_at) : undefined,
			nextRunAt: row.next_run_at ? new Date(row.next_run_at) : undefined,
			runAt: row.run_at ? new Date(row.run_at) : undefined,
			lockedBy: row.locked_by || undefined,
			lockedAt: row.locked_at ? new Date(row.locked_at) : undefined,
			createdAt: row.created_at ? new Date(row.created_at) : new Date(),
		};
	}, [scheduleRows]);

	const runs: ScheduleRun[] = useMemo(() => {
		return runRows.map((row) => ({
			id: row.id,
			scheduleId: row.schedule_id,
			execution: row.execution || undefined,
			threadId: row.thread_id || undefined,
			result: row.result || undefined,
			startedAt: new Date(row.started_at),
			completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
			durationMs: row.duration_ms || undefined,
			status: row.status as ScheduleRunStatus,
			errorType: row.error_type || undefined,
			errorMessage: row.error_message || undefined,
			errorStack: row.error_stack || undefined,
			attemptNumber: row.attempt_number || undefined,
			retryOfRunId: row.retry_of_run_id || undefined,
			triggeredBy: row.triggered_by || undefined,
			scheduledTime: new Date(row.scheduled_time),
		}));
	}, [runRows]);

	const [activeTab, setActiveTab] = useState("details");

	const handleBack = () => {
		navigate({ to: "/schedules" });
	};

	const handleSave = async (data: ScheduleFormData) => {
		try {
			await updateSchedule(scheduleId, {
				name: data.name,
				cron: data.cron,
				prompt: data.prompt,
				timezone: data.timezone,
				threadTitleTemplate: data.threadTitleTemplate,
				enabled: data.enabled,
			});
			navigate({ to: "/schedules" });
		} catch (error) {
			console.error("Failed to update schedule:", error);
		}
	};

	const handleDelete = async () => {
		try {
			await deleteSchedule(scheduleId);
			navigate({ to: "/schedules" });
		} catch (error) {
			console.error("Failed to delete schedule:", error);
		}
	};

	if (!schedule) {
		return (
			<div className="container mx-auto py-4 px-4">
				<p className="text-muted-foreground">Schedule not found</p>
			</div>
		);
	}

	return (
		<div className="container mx-auto py-4 px-4 space-y-4 max-w-4xl">
			{/* Header */}
			<div className="flex items-center gap-2">
				<Button variant="ghost" size="sm" onClick={handleBack}>
					<ArrowLeft className="h-4 w-4" />
				</Button>
				<h1 className="text-lg font-medium tracking-tight">{schedule.name}</h1>
			</div>

			{/* Tabs */}
			<Tabs value={activeTab} onValueChange={setActiveTab}>
				<TabsList>
					<TabsTrigger value="details">Details</TabsTrigger>
					<TabsTrigger value="history">Run History</TabsTrigger>
				</TabsList>

				<TabsContent value="details" className="space-y-4">
					<Card>
						<CardHeader>
							<CardTitle>Schedule Configuration</CardTitle>
						</CardHeader>
						<CardContent>
							<ScheduleForm
								schedule={schedule}
								onSave={handleSave}
								onCancel={handleBack}
								onDelete={handleDelete}
							/>
						</CardContent>
					</Card>
				</TabsContent>

				<TabsContent value="history">
					<Card>
						<CardHeader>
							<CardTitle>Run History</CardTitle>
						</CardHeader>
						<CardContent>
							<RunHistoryTable runs={runs} />
						</CardContent>
					</Card>
				</TabsContent>
			</Tabs>
		</div>
	);
}
