/**
 * Database queries for messages
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { asc, eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { messages } from '../drizzle-schema'

/**
 * Database row type for messages (snake_case)
 * Drizzle stores dates as ISO strings in SQLite text columns
 */
interface MessageRow {
  id: string
  thread_id: string
  role: string
  content: string
  created_at: string
}

/**
 * Convert database row to Message type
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
 * NOTE: These functions use a global db instance (set by setMessagesDatabase).
 * TODO: Update all callers to pass db instance explicitly.
 */

let _globalDb: HubDatabase | null = null

/**
 * Set the database instance.
 */
export function setMessagesDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Messages database not initialized. Call setMessagesDatabase() first.')
  }
  return _globalDb
}

/**
 * Create a new message
 */
export async function createMessage(input: CreateMessageInput): Promise<Message> {
  const db = getDb()
  const id = input.id || generateMessageId()
  const now = new Date().toISOString()

  const messageData = {
    id,
    thread_id: input.threadId,
    role: input.role,
    content: input.content,
    created_at: now,
  }

  await db.insert(messages).values(messageData)

  return rowToMessage(messageData)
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
