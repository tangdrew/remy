/**
 * Schedule data hook - Zero Sync integration
 * Uses Zero queries for real-time schedule sync across devices
 */

import { useCallback, useMemo, useState } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type {
	Schedule,
	ScheduleRun,
	ScheduleRunStatus,
} from "../types/schedule";

interface CreateScheduleInput {
	name: string;
	cron: string;
	prompt: string;
	timezone?: string;
	enabled?: boolean;
	type?: "recurring" | "one_time";
	threadTitleTemplate?: string;
	allowedTools?: string[];
}

interface UpdateScheduleInput {
	name?: string;
	cron?: string;
	prompt?: string;
	timezone?: string;
	enabled?: boolean;
	type?: "recurring" | "one_time";
	threadTitleTemplate?: string;
	allowedTools?: string[];
}

interface UseSchedulesReturn {
	schedules: Schedule[];
	runs: ScheduleRun[];
	runningSchedules: Set<string>;
	createSchedule: (input: CreateScheduleInput) => Promise<Schedule>;
	updateSchedule: (
		scheduleId: string,
		updates: UpdateScheduleInput,
	) => Promise<void>;
	deleteSchedule: (scheduleId: string) => Promise<void>;
	toggleEnabled: (scheduleId: string) => Promise<void>;
	triggerSchedule: (scheduleId: string) => Promise<void>;
	getScheduleRuns: (scheduleId: string) => ScheduleRun[];
}

/**
 * Convert Zero schedule row to app Schedule type
 */
function convertToAppSchedule(row: any): Schedule {
	return {
		id: row.id,
		name: row.name,
		cron: row.cron,
		prompt: row.prompt,
		timezone: row.timezone || undefined,
		enabled: row.enabled ?? true,
		type: row.type || undefined,
		execution: row.execution || undefined,
		threadTitleTemplate: row.thread_title_template || undefined,
		allowedTools: row.allowed_tools || undefined,
		function: row.function || undefined,
		functionConfig: row.function_config || undefined,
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
}

/**
 * Convert Zero schedule run row to app ScheduleRun type
 */
function convertToAppScheduleRun(row: any): ScheduleRun {
	return {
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
	};
}

export function useSchedules(): UseSchedulesReturn {
	const zero = useZero();
	const [scheduleRows] = useQuery(queries.schedules.all());
	const [runRows] = useQuery(queries.scheduleRuns.recent());
	const [runningSchedules, setRunningSchedules] = useState<Set<string>>(
		new Set(),
	);

	// Convert Zero rows to app types
	const schedules = useMemo(() => {
		return scheduleRows.map(convertToAppSchedule);
	}, [scheduleRows]);

	const runs = useMemo(() => {
		return runRows.map(convertToAppScheduleRun);
	}, [runRows]);

	const createSchedule = useCallback(
		async (input: CreateScheduleInput): Promise<Schedule> => {
			const scheduleId = crypto.randomUUID();
			const timestamp = Date.now();

			try {
				// Use Zero mutator to create schedule
				await zero.mutate(
					mutators.schedules.create({
						id: scheduleId,
						name: input.name,
						cron: input.cron,
						prompt: input.prompt,
						timezone: input.timezone,
						enabled: input.enabled ?? true,
						type: input.type,
						thread_title_template: input.threadTitleTemplate,
						allowed_tools: input.allowedTools,
						timestamp,
					}),
				);

				// Return the created schedule
				return {
					id: scheduleId,
					name: input.name,
					cron: input.cron,
					prompt: input.prompt,
					timezone: input.timezone,
					enabled: input.enabled ?? true,
					type: input.type,
					threadTitleTemplate: input.threadTitleTemplate,
					allowedTools: input.allowedTools,
					createdAt: new Date(timestamp),
				};
			} catch (error) {
				console.error("[useSchedules] Failed to create schedule:", error);
				throw error;
			}
		},
		[zero],
	);

	const updateSchedule = useCallback(
		async (scheduleId: string, updates: UpdateScheduleInput) => {
			try {
				const timestamp = Date.now();
				const updateData: {
					id: string;
					name?: string;
					cron?: string;
					prompt?: string;
					timezone?: string;
					enabled?: boolean;
					type?: string;
					thread_title_template?: string;
					allowed_tools?: string[];
					timestamp: number;
				} = {
					id: scheduleId,
					timestamp,
				};

				if (updates.name !== undefined) updateData.name = updates.name;
				if (updates.cron !== undefined) updateData.cron = updates.cron;
				if (updates.prompt !== undefined) updateData.prompt = updates.prompt;
				if (updates.timezone !== undefined)
					updateData.timezone = updates.timezone;
				if (updates.enabled !== undefined) updateData.enabled = updates.enabled;
				if (updates.type !== undefined) updateData.type = updates.type;
				if (updates.threadTitleTemplate !== undefined)
					updateData.thread_title_template = updates.threadTitleTemplate;
				if (updates.allowedTools !== undefined)
					updateData.allowed_tools = updates.allowedTools;

				// Use Zero mutator to update schedule
				await zero.mutate(mutators.schedules.update(updateData));
			} catch (error) {
				console.error("[useSchedules] Failed to update schedule:", error);
				throw error;
			}
		},
		[zero],
	);

	const deleteSchedule = useCallback(
		async (scheduleId: string) => {
			try {
				// Use Zero mutator to delete schedule
				await zero.mutate(mutators.schedules.delete({ id: scheduleId }));
			} catch (error) {
				console.error("[useSchedules] Failed to delete schedule:", error);
				throw error;
			}
		},
		[zero],
	);

	const toggleEnabled = useCallback(
		async (scheduleId: string) => {
			const schedule = schedules.find((s) => s.id === scheduleId);
			if (!schedule) return;

			try {
				const timestamp = Date.now();
				// Use Zero mutator to toggle schedule enabled state
				await zero.mutate(
					mutators.schedules.update({
						id: scheduleId,
						enabled: !schedule.enabled,
						timestamp,
					}),
				);
			} catch (error) {
				console.error("[useSchedules] Failed to toggle schedule:", error);
				throw error;
			}
		},
		[schedules, zero],
	);

	const triggerSchedule = useCallback(
		async (scheduleId: string): Promise<void> => {
			const runId = crypto.randomUUID();
			const timestamp = Date.now();

			try {
				// Mark schedule as running in UI (for immediate feedback)
				setRunningSchedules((current) => new Set(current).add(scheduleId));

				// Use Zero mutation to trigger the schedule
				// This creates a run record optimistically and triggers execution on server
				await zero.mutate(
					mutators.scheduleRuns.trigger({
						run_id: runId,
						schedule_id: scheduleId,
						timestamp,
					}),
				);

				console.log(
					`[useSchedules] Schedule ${scheduleId} triggered successfully (run: ${runId})`,
				);
			} catch (error) {
				console.error("[useSchedules] Failed to trigger schedule:", error);
				throw error;
			} finally {
				// Remove from running set after a short delay to show feedback
				// The actual run status will be tracked via the run record in Zero
				setTimeout(() => {
					setRunningSchedules((current) => {
						const next = new Set(current);
						next.delete(scheduleId);
						return next;
					});
				}, 2000);
			}
		},
		[zero],
	);

	const getScheduleRuns = useCallback(
		(scheduleId: string): ScheduleRun[] => {
			return runs.filter((run) => run.scheduleId === scheduleId);
		},
		[runs],
	);

	return {
		schedules,
		runs,
		runningSchedules,
		createSchedule,
		updateSchedule,
		deleteSchedule,
		toggleEnabled,
		triggerSchedule,
		getScheduleRuns,
	};
}
