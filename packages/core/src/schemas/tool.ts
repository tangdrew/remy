/**
 * Tool Zod schemas - runtime validation for tool call and definition entities
 */

import { z } from 'zod'

export const ToolCallStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'failed',
  'cancelled',
])

export const ToolAccessLevelSchema = z.enum(['disabled', 'approval', 'auto'])

export const ToolConfigSchema = z.record(z.string(), ToolAccessLevelSchema)

export const ToolCallSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  tool: z.string(),
  arguments: z.unknown(),
  workerId: z.string().nullable(),
  status: ToolCallStatusSchema,
  result: z.unknown().nullable(),
  error: z.unknown().nullable(),
  startedAt: z.coerce.date().nullable(),
  completedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export const CreateToolCallInputSchema = z.object({
  id: z.string().optional(),
  threadId: z.string(),
  tool: z.string(),
  arguments: z.unknown(),
  workerId: z.string().optional(),
})

export const UpdateToolCallInputSchema = z.object({
  workerId: z.string().optional(),
  status: ToolCallStatusSchema.optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
  startedAt: z.coerce.date().optional(),
  completedAt: z.coerce.date().optional(),
})

// Tool plugin system schemas
export const JsonSchemaSchema: z.ZodType<any> = z.lazy(() =>
  z
    .object({
      type: z.string().optional(),
      properties: z.record(z.string(), JsonSchemaSchema).optional(),
      items: JsonSchemaSchema.optional(),
      required: z.array(z.string()).optional(),
      description: z.string().optional(),
      enum: z.array(z.unknown()).optional(),
    })
    .passthrough()
)

export const ToolDefinitionSchema = z.object({
  name: z.string(),
  description: z.string(),
  inputSchema: JsonSchemaSchema,
  annotations: z
    .object({
      destructiveHint: z.boolean().optional(),
      readOnlyHint: z.boolean().optional(),
      idempotentHint: z.boolean().optional(),
      approvalTimeoutMs: z.number().optional(),
    })
    .optional(),
})

export const ToolResultSchema = z.record(z.string(), z.unknown())

export const ToolErrorSchema = z.object({
  message: z.string(),
  code: z.string().optional(),
  details: z.unknown().optional(),
})
