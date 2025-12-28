/**
 * Schedule entity - represents a scheduled task
 */

/**
 * Base fields shared by all schedule types
 */
export interface ScheduleBase {
  id: string
  name: string
  enabled: boolean
  prompt: string
  threadTitleTemplate: string | null
  allowedTools: string[]
  timezone: string // IANA timezone string (default: 'UTC')
  nextRunAt: Date | null
  lastRunAt: Date | null
  createdAt: Date
  // Retry configuration
  retryEnabled: boolean
  maxRetries: number
  retryDelayMs: number
  retryBackoffMultiplier: number
}

/**
 * Recurring schedule using cron expression
 */
export interface RecurringSchedule extends ScheduleBase {
  type: 'recurring'
  cron: string
}

/**
 * One-time schedule that runs at a specific time
 */
export interface OneTimeSchedule extends ScheduleBase {
  type: 'once'
  runAt: Date
}

/**
 * Discriminated union of schedule types
 */
export type Schedule = RecurringSchedule | OneTimeSchedule

/**
 * Input for creating a recurring schedule
 */
export interface CreateRecurringScheduleInput {
  id?: string
  type: 'recurring'
  name: string
  cron: string
  enabled?: boolean
  prompt: string
  threadTitleTemplate?: string
  allowedTools?: string[]
  timezone?: string
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Input for creating a one-time schedule
 */
export interface CreateOneTimeScheduleInput {
  id?: string
  type: 'once'
  name: string
  runAt: Date
  enabled?: boolean
  prompt: string
  threadTitleTemplate?: string
  allowedTools?: string[]
  timezone?: string
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Discriminated union for schedule creation
 */
export type CreateScheduleInput = CreateRecurringScheduleInput | CreateOneTimeScheduleInput

/**
 * Input for updating a schedule
 */
export interface UpdateScheduleInput {
  name?: string
  cron?: string
  runAt?: Date
  enabled?: boolean
  prompt?: string
  threadTitleTemplate?: string
  allowedTools?: string[]
  timezone?: string
  nextRunAt?: Date
  lastRunAt?: Date
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Schedule run status
 */
export type ScheduleRunStatus = 'running' | 'completed' | 'failed' | 'timed_out'

/**
 * How the schedule run was triggered
 */
export type TriggeredBy = 'cron' | 'manual' | 'retry'

/**
 * Execution history for a schedule run
 */
export interface ScheduleRun {
  id: string
  scheduleId: string
  threadId: string | null
  startedAt: Date
  completedAt: Date | null
  durationMs: number | null
  status: ScheduleRunStatus
  errorType: string | null
  errorMessage: string | null
  errorStack: string | null
  attemptNumber: number
  retryOfRunId: string | null
  triggeredBy: TriggeredBy
  scheduledTime: Date
}

/**
 * Input for creating a schedule run
 */
export interface CreateScheduleRunInput {
  id?: string
  scheduleId: string
  threadId?: string
  scheduledTime: Date
  triggeredBy?: TriggeredBy
  attemptNumber?: number
  retryOfRunId?: string
}

/**
 * Input for updating a schedule run
 */
export interface UpdateScheduleRunInput {
  threadId?: string
  completedAt?: Date
  durationMs?: number
  status?: ScheduleRunStatus
  errorType?: string
  errorMessage?: string
  errorStack?: string
}
