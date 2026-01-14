/**
 * Schedule types for task automation
 * These match the actual database schema columns
 */

export type ScheduleType = "recurring" | "one_time";
export type ScheduleExecutionType = "agent" | "function";

export interface Schedule {
	id: string;
	name: string;
	cron: string; // Cron expression (e.g., "0 9 * * *")
	prompt: string; // The prompt/instructions for the scheduled task
	timezone?: string;
	enabled: boolean;
	type?: ScheduleType;
	execution?: ScheduleExecutionType;
	threadTitleTemplate?: string;
	allowedTools?: string[];
	// Function execution fields
	function?: string;
	functionConfig?: Record<string, unknown>;
	// Retry configuration
	retryEnabled?: boolean;
	maxRetries?: number;
	retryDelayMs?: number;
	retryBackoffMultiplier?: number;
	// Runtime state
	lastRunAt?: Date;
	nextRunAt?: Date;
	runAt?: Date; // For one-time schedules
	lockedBy?: string;
	lockedAt?: Date;
	createdAt: Date;
}

export type ScheduleRunStatus =
	| "pending"
	| "running"
	| "completed"
	| "failed"
	| "cancelled";

export interface ScheduleRun {
	id: string;
	scheduleId: string;
	execution?: string;
	threadId?: string;
	result?: unknown;
	startedAt: Date;
	completedAt?: Date;
	durationMs?: number;
	status: ScheduleRunStatus;
	errorType?: string;
	errorMessage?: string;
	errorStack?: string;
	attemptNumber?: number;
	retryOfRunId?: string;
	triggeredBy?: string;
	scheduledTime: Date;
}
