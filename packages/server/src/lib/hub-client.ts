/**
 * Hub API client functions for server package
 * Provides typed interfaces to the Remy hub server for server-side rendering
 */

/**
 * Get the hub URL from environment
 */
function getHubUrl(): string {
  return import.meta.env.VITE_HUB_URL || 'http://localhost:3001'
}

/**
 * Trigger agent execution for a thread
 *
 * Called after creating user + assistant messages via Zero mutations.
 * The agent will stream responses via the SSE endpoint.
 *
 * @param threadId - Thread to run agent on
 * @param assistantMessageId - Pre-created assistant message placeholder
 */
export async function triggerRun(threadId: string, assistantMessageId: string): Promise<void> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/threads/${threadId}/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      assistantMessageId,
    }),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Failed to trigger run: ${response.statusText} - ${text}`)
  }
}

/**
 * Schedule API Types - imported from @remy/core
 */
import type { Schedule, ScheduleRun, CreateScheduleInput, UpdateScheduleInput } from '@remy/core'

/**
 * Fetch all schedules
 */
export async function fetchSchedules(): Promise<Schedule[]> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch schedules: ${response.statusText}`)
  }

  const json = await response.json()

  // Handle various response formats
  const rawData = Array.isArray(json) ? json : (json.schedules ?? json.data)
  const data = Array.isArray(rawData) ? rawData : []

  // Convert each schedule using parser
  return data.map((item: unknown) => parseScheduleResponse(item))
}

/**
 * Fetch a single schedule by ID
 */
export async function fetchSchedule(id: string): Promise<Schedule> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules/${id}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch schedule: ${response.statusText}`)
  }

  const json = await response.json()
  return parseScheduleResponse(json)
}

/**
 * Create a new schedule
 */
export async function createSchedule(data: CreateScheduleInput): Promise<Schedule> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  })

  if (!response.ok) {
    throw new Error(`Failed to create schedule: ${response.statusText}`)
  }

  const json = await response.json()
  return parseScheduleResponse(json)
}

/**
 * Update a schedule
 */
export async function updateSchedule(id: string, data: UpdateScheduleInput): Promise<Schedule> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  })

  if (!response.ok) {
    throw new Error(`Failed to update schedule: ${response.statusText}`)
  }

  const json = await response.json()
  return parseScheduleResponse(json)
}

/**
 * Delete a schedule
 */
export async function deleteSchedule(id: string): Promise<void> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules/${id}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to delete schedule: ${response.statusText}`)
  }
}

/**
 * Trigger a schedule to run immediately
 */
export async function triggerSchedule(id: string): Promise<void> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules/${id}/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to trigger schedule: ${response.statusText}`)
  }
}

/**
 * Fetch execution history (runs) for a schedule
 */
export async function fetchScheduleRuns(scheduleId: string): Promise<ScheduleRun[]> {
  const hubUrl = getHubUrl()
  const response = await fetch(`${hubUrl}/schedules/${scheduleId}/runs`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch schedule runs: ${response.statusText}`)
  }

  const json = await response.json()

  // Handle various response formats
  const data = (Array.isArray(json) ? json : (json.runs ?? json.data ?? [])) as Array<{
    id: string
    scheduleId: string
    threadId: string | null
    startedAt: string
    completedAt: string | null
    durationMs: number | null
    status: string
    errorType: string | null
    errorMessage: string | null
    errorStack: string | null
    attemptNumber: number
    retryOfRunId: string | null
    triggeredBy: string
    scheduledTime: string
  }>

  // Convert date strings to Date objects
  return data.map((run) => ({
    ...run,
    startedAt: new Date(run.startedAt),
    completedAt: run.completedAt ? new Date(run.completedAt) : null,
    scheduledTime: new Date(run.scheduledTime),
  })) as ScheduleRun[]
}

/**
 * Parse schedule response from API into proper Schedule type
 */
function parseScheduleResponse(json: unknown): Schedule {
  // Handle response format
  const raw = (json as any).schedule ?? (json as any).data ?? json

  // Convert date strings to Date objects
  const base = {
    id: raw.id,
    name: raw.name,
    enabled: raw.enabled,
    timezone: raw.timezone ?? 'America/New_York',
    nextRunAt: raw.nextRunAt ? new Date(raw.nextRunAt) : null,
    lastRunAt: raw.lastRunAt ? new Date(raw.lastRunAt) : null,
    createdAt: new Date(raw.createdAt),
    retryEnabled: raw.retryEnabled ?? false,
    maxRetries: raw.maxRetries ?? 3,
    retryDelayMs: raw.retryDelayMs ?? 60000,
    retryBackoffMultiplier: raw.retryBackoffMultiplier ?? 2.0,
  }

  const execution = raw.execution ?? 'agent'
  const executionFields =
    execution === 'agent'
      ? {
          execution: 'agent' as const,
          prompt: raw.prompt,
          threadTitleTemplate: raw.threadTitleTemplate ?? null,
          allowedTools: raw.allowedTools ?? [],
        }
      : {
          execution: 'function' as const,
          function: raw.function,
          ...(raw.config && { config: raw.config }),
        }

  if (raw.type === 'once') {
    return {
      ...base,
      ...executionFields,
      type: 'once' as const,
      runAt: new Date(raw.runAt),
    }
  }

  return {
    ...base,
    ...executionFields,
    type: 'recurring' as const,
    cron: raw.cron,
  }
}
