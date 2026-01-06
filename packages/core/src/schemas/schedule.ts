/**
 * Schedule Zod schemas - runtime validation for schedule entities
 */

import { z } from 'zod'

/**
 * Base schema shared by all schedule types
 */
const ScheduleBaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  prompt: z.string(),
  threadTitleTemplate: z.string().nullable(),
  allowedTools: z.array(z.string()),
  timezone: z.string().default('America/New_York'),
  nextRunAt: z.coerce.date().nullable(),
  lastRunAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  // Retry configuration
  retryEnabled: z.boolean().default(false),
  maxRetries: z.number().int().min(0).default(3),
  retryDelayMs: z.number().int().min(0).default(60000),
  retryBackoffMultiplier: z.number().min(1).default(2.0),
})

/**
 * Recurring schedule schema
 */
export const RecurringScheduleSchema = ScheduleBaseSchema.extend({
  type: z.literal('recurring'),
  cron: z.string(),
})

/**
 * One-time schedule schema
 */
export const OneTimeScheduleSchema = ScheduleBaseSchema.extend({
  type: z.literal('once'),
  runAt: z.coerce.date(),
})

/**
 * Discriminated union for schedules
 */
export const ScheduleSchema = z.discriminatedUnion('type', [
  RecurringScheduleSchema,
  OneTimeScheduleSchema,
])

/**
 * Input schema for creating a recurring schedule
 */
export const CreateRecurringScheduleInputSchema = z.object({
  id: z.string().optional(),
  type: z.literal('recurring'),
  name: z.string(),
  cron: z.string(),
  enabled: z.boolean().optional().default(true),
  prompt: z.string(),
  threadTitleTemplate: z.string().optional(),
  allowedTools: z.array(z.string()).optional().default([]),
  timezone: z.string().optional().default('America/New_York'),
  retryEnabled: z.boolean().optional().default(false),
  maxRetries: z.number().int().min(0).optional().default(3),
  retryDelayMs: z.number().int().min(0).optional().default(60000),
  retryBackoffMultiplier: z.number().min(1).optional().default(2.0),
})

/**
 * Input schema for creating a one-time schedule
 */
export const CreateOneTimeScheduleInputSchema = z.object({
  id: z.string().optional(),
  type: z.literal('once'),
  name: z.string(),
  runAt: z.coerce.date(),
  enabled: z.boolean().optional().default(true),
  prompt: z.string(),
  threadTitleTemplate: z.string().optional(),
  allowedTools: z.array(z.string()).optional().default([]),
  timezone: z.string().optional().default('America/New_York'),
  retryEnabled: z.boolean().optional().default(false),
  maxRetries: z.number().int().min(0).optional().default(3),
  retryDelayMs: z.number().int().min(0).optional().default(60000),
  retryBackoffMultiplier: z.number().min(1).optional().default(2.0),
})

/**
 * Discriminated union for schedule creation
 */
export const CreateScheduleInputSchema = z.discriminatedUnion('type', [
  CreateRecurringScheduleInputSchema,
  CreateOneTimeScheduleInputSchema,
])

/**
 * Input schema for updating a schedule
 */
export const UpdateScheduleInputSchema = z.object({
  name: z.string().optional(),
  cron: z.string().optional(),
  runAt: z.coerce.date().optional(),
  enabled: z.boolean().optional(),
  prompt: z.string().optional(),
  threadTitleTemplate: z.string().optional(),
  allowedTools: z.array(z.string()).optional(),
  timezone: z.string().optional(),
  nextRunAt: z.coerce.date().optional(),
  lastRunAt: z.coerce.date().optional(),
  retryEnabled: z.boolean().optional(),
  maxRetries: z.number().int().min(0).optional(),
  retryDelayMs: z.number().int().min(0).optional(),
  retryBackoffMultiplier: z.number().min(1).optional(),
})

/**
 * Schedule run status schema
 */
export const ScheduleRunStatusSchema = z.enum(['running', 'completed', 'failed', 'timed_out'])

/**
 * Triggered by schema
 */
export const TriggeredBySchema = z.enum(['cron', 'manual', 'retry'])

/**
 * Schedule run schema
 */
export const ScheduleRunSchema = z.object({
  id: z.string(),
  scheduleId: z.string(),
  threadId: z.string().nullable(),
  startedAt: z.coerce.date(),
  completedAt: z.coerce.date().nullable(),
  durationMs: z.number().int().nullable(),
  status: ScheduleRunStatusSchema,
  errorType: z.string().nullable(),
  errorMessage: z.string().nullable(),
  errorStack: z.string().nullable(),
  attemptNumber: z.number().int().min(1).default(1),
  retryOfRunId: z.string().nullable(),
  triggeredBy: TriggeredBySchema,
  scheduledTime: z.coerce.date(),
})

/**
 * Input schema for creating a schedule run
 */
export const CreateScheduleRunInputSchema = z.object({
  id: z.string().optional(),
  scheduleId: z.string(),
  threadId: z.string().optional(),
  scheduledTime: z.coerce.date(),
  triggeredBy: TriggeredBySchema.optional().default('cron'),
  attemptNumber: z.number().int().min(1).optional().default(1),
  retryOfRunId: z.string().optional(),
})

/**
 * Input schema for updating a schedule run
 */
export const UpdateScheduleRunInputSchema = z.object({
  threadId: z.string().optional(),
  completedAt: z.coerce.date().optional(),
  durationMs: z.number().int().optional(),
  status: ScheduleRunStatusSchema.optional(),
  errorType: z.string().optional(),
  errorMessage: z.string().optional(),
  errorStack: z.string().optional(),
})
