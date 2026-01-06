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
  timezone: string // IANA timezone string (default: 'America/New_York')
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
 * Agent schedule - runs AI agent with prompt
 */
export interface AgentSchedule extends ScheduleBase {
  execution: 'agent'
  prompt: string
  threadTitleTemplate: string | null
  allowedTools: string[]
}

/**
 * Function schedule - runs deterministic function
 */
export interface FunctionSchedule extends ScheduleBase {
  execution: 'function'
  function: string // Registry key, e.g., 'obsidian.syncTasks'
  config?: Record<string, unknown> // Optional function-specific config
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
 * Combines timing (recurring/once) with execution (agent/function)
 */
export type Schedule =
  | (AgentSchedule & RecurringSchedule)
  | (AgentSchedule & OneTimeSchedule)
  | (FunctionSchedule & RecurringSchedule)
  | (FunctionSchedule & OneTimeSchedule)

/**
 * Base input fields shared by all schedule creation inputs
 */
export interface CreateScheduleInputBase {
  id?: string
  name: string
  enabled?: boolean
  timezone?: string
  retryEnabled?: boolean
  maxRetries?: number
  retryDelayMs?: number
  retryBackoffMultiplier?: number
}

/**
 * Input for creating an agent schedule
 */
export interface CreateAgentScheduleInput extends CreateScheduleInputBase {
  execution?: 'agent' // Optional, defaults to 'agent' for backward compatibility
  prompt: string
  threadTitleTemplate?: string
  allowedTools?: string[]
}

/**
 * Input for creating a function schedule
 */
export interface CreateFunctionScheduleInput extends CreateScheduleInputBase {
  execution: 'function'
  function: string
  config?: Record<string, unknown>
}

/**
 * Input for creating a recurring schedule
 */
export interface CreateRecurringScheduleInput extends CreateScheduleInputBase {
  type: 'recurring'
  cron: string
}

/**
 * Input for creating a one-time schedule
 */
export interface CreateOneTimeScheduleInput extends CreateScheduleInputBase {
  type: 'once'
  runAt: Date
}

/**
 * Discriminated union for schedule creation
 * Combines timing (recurring/once) with execution (agent/function)
 */
export type CreateScheduleInput =
  | (CreateAgentScheduleInput & CreateRecurringScheduleInput)
  | (CreateAgentScheduleInput & CreateOneTimeScheduleInput)
  | (CreateFunctionScheduleInput & CreateRecurringScheduleInput)
  | (CreateFunctionScheduleInput & CreateOneTimeScheduleInput)

/**
 * Input for updating a schedule
 */
export interface UpdateScheduleInput {
  name?: string
  cron?: string
  runAt?: Date
  enabled?: boolean
  execution?: 'agent' | 'function'
  // Agent-specific fields
  prompt?: string
  threadTitleTemplate?: string
  allowedTools?: string[]
  // Function-specific fields
  function?: string
  config?: Record<string, unknown>
  // Shared fields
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
  execution: 'agent' | 'function'
  threadId: string | null // Only for agent runs
  result: string | null // JSON-stringified function result, null for agent runs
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
  execution: 'agent' | 'function'
  threadId?: string // Only for agent runs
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
  result?: string // JSON-stringified function result
  completedAt?: Date
  durationMs?: number
  status?: ScheduleRunStatus
  errorType?: string
  errorMessage?: string
  errorStack?: string
}
