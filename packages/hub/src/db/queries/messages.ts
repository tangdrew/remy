/**
 * Database queries for messages
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { asc, eq } from 'drizzle-orm'
import { getDb, initDb } from '../instance'
import type { HubDatabase } from '../drizzle-client'
import { messages, messageParts } from '../drizzle-schema'

/**
 * Database row type for messages (snake_case)
 * Drizzle stores dates as ISO strings in Postgres text columns
 */
interface MessageRow {
  id: string
  thread_id: string
  role: string
  content: string
  status: string
  error: string | null
  created_at: string
}

/**
 * Convert database row to Message type
 * Note: status and error are stored in DB but not yet in core Message type
 */
function rowToMessage(row: MessageRow): Message {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as MessageRole,
    content: row.content,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Extended message type with streaming fields
 * TODO: Move to @remy/core once Message type is updated
 */
export interface MessageWithStatus extends Message {
  status: 'streaming' | 'completed' | 'error'
  error?: string
}

/**
 * Convert database row to MessageWithStatus type
 */
function rowToMessageWithStatus(row: MessageRow): MessageWithStatus {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as MessageRole,
    content: row.content,
    status: row.status as 'streaming' | 'completed' | 'error',
    error: row.error ?? undefined,
    createdAt: new Date(row.created_at),
  }
}

/**
 * @deprecated Use initDb() from '@remy/hub/db' instead.
 * Kept for backwards compatibility during migration.
 */
export function setMessagesDatabase(db: HubDatabase): void {
  initDb(db)
}

/**
 * Create a new message
 */
export async function createMessage(
  input: CreateMessageInput & { status?: 'streaming' | 'completed' }
): Promise<Message> {
  const db = getDb()
  const id = input.id || generateMessageId()
  const now = new Date().toISOString()

  const messageData = {
    id,
    thread_id: input.threadId,
    role: input.role,
    content: input.content,
    status: input.status || 'completed',
    error: null,
    created_at: now,
  }

  await db.insert(messages).values(messageData)

  return rowToMessage(messageData)
}

/**
 * Update a message's content, status, and/or error
 */
export async function updateMessage(
  id: string,
  input: { content?: string; status?: 'streaming' | 'completed' | 'error'; error?: string }
): Promise<MessageWithStatus | null> {
  const db = getDb()

  const [current] = await db.select().from(messages).where(eq(messages.id, id)).limit(1)
  if (!current) {
    return null
  }

  const updateData: Partial<typeof current> = {}
  if (input.content !== undefined) {
    updateData.content = input.content
  }
  if (input.status !== undefined) {
    updateData.status = input.status
  }
  if (input.error !== undefined) {
    updateData.error = input.error
  }

  await db.update(messages).set(updateData).where(eq(messages.id, id))

  const [updated] = await db.select().from(messages).where(eq(messages.id, id)).limit(1)
  return updated ? rowToMessageWithStatus(updated) : null
}

/**
 * Get a message by ID
 */
export async function getMessage(id: string): Promise<Message | null> {
  const db = getDb()
  const [row] = await db.select().from(messages).where(eq(messages.id, id)).limit(1)
  return row ? rowToMessage(row) : null
}

/**
 * Get a message by ID with status fields
 */
export async function getMessageWithStatus(id: string): Promise<MessageWithStatus | null> {
  const db = getDb()
  const [row] = await db.select().from(messages).where(eq(messages.id, id)).limit(1)
  return row ? rowToMessageWithStatus(row) : null
}

/**
 * List messages in a thread
 */
export async function listMessages(threadId: string): Promise<Message[]> {
  const db = getDb()

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.thread_id, threadId))
    .orderBy(asc(messages.created_at))

  return rows.map(rowToMessage)
}

/**
 * List messages with pagination
 */
export async function listMessagesPaginated(
  threadId: string,
  options?: { limit?: number; offset?: number }
): Promise<Message[]> {
  const db = getDb()
  const limit = options?.limit ?? 50
  const offset = options?.offset ?? 0

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.thread_id, threadId))
    .orderBy(asc(messages.created_at))
    .limit(limit)
    .offset(offset)

  return rows.map(rowToMessage)
}

/**
 * Delete a message
 */
export async function deleteMessage(id: string): Promise<boolean> {
  const db = getDb()

  const [current] = await db.select().from(messages).where(eq(messages.id, id)).limit(1)
  if (!current) {
    return false
  }

  await db.delete(messages).where(eq(messages.id, id))

  return true
}

/**
 * Delete all messages in a thread
 */
export async function deleteThreadMessages(threadId: string): Promise<number> {
  const db = getDb()

  const threadMessages = await db.select().from(messages).where(eq(messages.thread_id, threadId))

  if (threadMessages.length === 0) {
    return 0
  }

  await db.delete(messages).where(eq(messages.thread_id, threadId))

  return threadMessages.length
}

/**
 * Get message count for a thread
 */
export async function getMessageCount(threadId: string): Promise<number> {
  const db = getDb()

  const rows = await db.select().from(messages).where(eq(messages.thread_id, threadId))

  return rows.length
}

/**
 * Get a message with its parts (joined)
 */
export async function getMessageWithParts(id: string): Promise<MessageWithParts | null> {
  const db = getDb()

  const message = await getMessageWithStatus(id)
  if (!message) {
    return null
  }

  const parts = await db
    .select()
    .from(messageParts)
    .where(eq(messageParts.message_id, id))
    .orderBy(asc(messageParts.part_index))

  return {
    ...message,
    parts,
  }
}

/**
 * Get all messages in a thread with their parts (joined)
 */
export async function getThreadMessagesWithParts(threadId: string): Promise<MessageWithParts[]> {
  const db = getDb()

  // Get all messages with status
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.thread_id, threadId))
    .orderBy(asc(messages.created_at))

  const threadMessages = rows.map(rowToMessageWithStatus)

  const messagesWithParts = await Promise.all(
    threadMessages.map(async (message) => {
      const parts = await db
        .select()
        .from(messageParts)
        .where(eq(messageParts.message_id, message.id))
        .orderBy(asc(messageParts.part_index))

      return {
        ...message,
        parts,
      }
    })
  )

  return messagesWithParts
}

/**
 * Message with parts type
 */
export interface MessageWithParts extends MessageWithStatus {
  parts: Array<{
    id: string
    message_id: string
    part_index: number
    type: string
    status: string
    content: string | null
    tool_call_id: string | null
    tool_name: string | null
    tool_arguments: unknown
    tool_result: unknown
    tool_error: unknown
    worker_id: string | null
    started_at: string | null
    completed_at: string | null
    created_at: string
  }>
}
