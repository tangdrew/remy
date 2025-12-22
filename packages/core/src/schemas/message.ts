/**
 * Message Zod schemas - runtime validation for message entities
 */

import { z } from "zod"

export const MessageRoleSchema = z.enum(["user", "assistant", "system"])

export const MessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  role: MessageRoleSchema,
  content: z.string(),
  createdAt: z.coerce.date(),
})

export const CreateMessageInputSchema = z.object({
  id: z.string().optional(),
  threadId: z.string(),
  role: MessageRoleSchema,
  content: z.string(),
})
