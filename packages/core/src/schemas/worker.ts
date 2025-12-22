/**
 * Worker Zod schemas - runtime validation for worker entities
 */

import { z } from 'zod'

export const WorkerStatusSchema = z.enum(['online', 'offline'])

export const WorkerPlatformSchema = z
  .object({
    os: z.string().optional(),
    arch: z.string().optional(),
    hostname: z.string().optional(),
  })
  .passthrough()

export const WorkerSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  secretHash: z.string(),
  platform: WorkerPlatformSchema.nullable(),
  capabilities: z.array(z.string()),
  tools: z.unknown().nullable(),
  status: WorkerStatusSchema,
  lastHeartbeat: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export const CreateWorkerInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  secretHash: z.string(),
  platform: WorkerPlatformSchema.optional(),
  capabilities: z.array(z.string()).optional(),
  tools: z.unknown().optional(),
})

export const UpdateWorkerInputSchema = z.object({
  name: z.string().optional(),
  platform: WorkerPlatformSchema.optional(),
  capabilities: z.array(z.string()).optional(),
  tools: z.unknown().optional(),
  status: WorkerStatusSchema.optional(),
  lastHeartbeat: z.coerce.date().optional(),
})

export const WorkerRegistrationSchema = z.object({
  workerId: z.string(),
  name: z.string().optional(),
  platform: WorkerPlatformSchema.optional(),
  capabilities: z.array(z.string()),
  tools: z.unknown(),
})
