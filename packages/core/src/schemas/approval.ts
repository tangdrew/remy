/**
 * Approval Zod schemas - runtime validation for approval entities
 */

import { z } from "zod"

export const ApprovalStatusSchema = z.enum(["pending", "approved", "denied", "expired"])

export const ApprovalSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  callId: z.string(),
  tool: z.string(),
  arguments: z.unknown(),
  summary: z.string().nullable(),
  status: ApprovalStatusSchema,
  decidedBy: z.string().nullable(),
  decidedAt: z.coerce.date().nullable(),
  expiresAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
})

export const CreateApprovalInputSchema = z.object({
  id: z.string().optional(),
  threadId: z.string(),
  callId: z.string(),
  tool: z.string(),
  arguments: z.unknown(),
  summary: z.string().optional(),
  expiresAt: z.coerce.date().optional(),
})

export const UpdateApprovalInputSchema = z.object({
  status: ApprovalStatusSchema.optional(),
  decidedBy: z.string().optional(),
  decidedAt: z.coerce.date().optional(),
})

export const ApprovalDecisionSchema = z.object({
  approvalId: z.string(),
  decision: z.enum(["approved", "denied"]),
  decidedBy: z.string().optional(),
})
