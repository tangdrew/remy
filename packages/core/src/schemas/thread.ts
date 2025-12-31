/**
 * Thread Zod schemas - runtime validation for thread entities
 */

import { z } from 'zod'
import { ToolConfigSchema } from './tool'

export const ThreadStatusSchema = z.enum(['active', 'completed', 'error', 'cancelled'])
export const ThreadSourceTypeSchema = z.enum(['user', 'schedule'])

export const ThreadSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  status: ThreadStatusSchema,
  sourceType: ThreadSourceTypeSchema,
  sourceId: z.string().nullable(),
  isTitleGenerated: z.boolean(),
  toolConfig: ToolConfigSchema.nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})

export const CreateThreadInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  sourceType: ThreadSourceTypeSchema,
  sourceId: z.string().optional(),
})

export const UpdateThreadInputSchema = z.object({
  title: z.string().optional(),
  status: ThreadStatusSchema.optional(),
  isTitleGenerated: z.boolean().optional(),
  toolConfig: ToolConfigSchema.nullable().optional(),
})
