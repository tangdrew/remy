/**
 * Schedule entity - represents a scheduled task
 */

export interface Schedule {
  id: string
  name: string
  cron: string
  enabled: boolean
  prompt: string
  threadTitleTemplate: string | null
  allowedTools: string[]
  nextRunAt: Date | null
  lastRunAt: Date | null
  createdAt: Date
}

export interface CreateScheduleInput {
  id?: string
  name: string
  cron: string
  enabled?: boolean
  prompt: string
  threadTitleTemplate?: string
  allowedTools?: string[]
}

export interface UpdateScheduleInput {
  name?: string
  cron?: string
  enabled?: boolean
  prompt?: string
  threadTitleTemplate?: string
  allowedTools?: string[]
  nextRunAt?: Date
  lastRunAt?: Date
}
