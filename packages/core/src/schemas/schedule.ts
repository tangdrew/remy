/**
 * Schedule Zod schemas - runtime validation for schedule entities
 */

import { z } from "zod"

export const ScheduleSchema = z.object({
  id: z.string(),
  name: z.string(),
  cron: z.string(),
  enabled: z.boolean(),
  prompt: z.string(),
  threadTitleTemplate: z.string().nullable(),
  allowedTools: z.array(z.string()),
  nextRunAt: z.coerce.date().nullable(),
  lastRunAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export const CreateScheduleInputSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  cron: z.string(),
  enabled: z.boolean().optional(),
  prompt: z.string(),
  threadTitleTemplate: z.string().optional(),
  allowedTools: z.array(z.string()).optional(),
})

export const UpdateScheduleInputSchema = z.object({
  name: z.string().optional(),
  cron: z.string().optional(),
  enabled: z.boolean().optional(),
  prompt: z.string().optional(),
  threadTitleTemplate: z.string().optional(),
  allowedTools: z.array(z.string()).optional(),
  nextRunAt: z.coerce.date().optional(),
  lastRunAt: z.coerce.date().optional(),
})
