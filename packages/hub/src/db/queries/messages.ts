/**
 * Database queries for messages
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { getDatabase } from '../client'

/**
 * Database row type for messages (snake_case from SQL)
 */
interface MessageRow {
  id: string
  thread_id: string
  role: MessageRole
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
    role: row.role,
    content: row.content,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Create a new message
 */
export async function createMessage(input: CreateMessageInput): Promise<Message> {
  const db = await getDatabase()
  const id = input.id || generateMessageId()

  const result = await db.query<MessageRow>(
    `INSERT INTO messages (id, thread_id, role, content)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [id, input.threadId, input.role, input.content]
  )

  if (result.rows.length === 0) {
    throw new Error('Failed to create message')
  }

  return rowToMessage(result.rows[0]!)
}

/**
 * Get a message by ID
 */
export async function getMessage(id: string): Promise<Message | null> {
  const db = await getDatabase()

  const result = await db.query<MessageRow>(`SELECT * FROM messages WHERE id = $1`, [id])

  return result.rows.length > 0 ? rowToMessage(result.rows[0]!) : null
}

/**
 * List messages in a thread
 */
export async function listMessages(threadId: string): Promise<Message[]> {
  const db = await getDatabase()

  const result = await db.query<MessageRow>(
    `SELECT * FROM messages 
     WHERE thread_id = $1 
     ORDER BY created_at ASC`,
    [threadId]
  )

  return result.rows.map(rowToMessage)
}

/**
 * List messages with pagination
 */
export async function listMessagesPaginated(
  threadId: string,
  options?: { limit?: number; offset?: number }
): Promise<Message[]> {
  const db = await getDatabase()
  const limit = options?.limit ?? 50
  const offset = options?.offset ?? 0

  const result = await db.query<MessageRow>(
    `SELECT * FROM messages 
     WHERE thread_id = $1 
     ORDER BY created_at ASC
     LIMIT $2 OFFSET $3`,
    [threadId, limit, offset]
  )

  return result.rows.map(rowToMessage)
}

/**
 * Delete a message
 */
export async function deleteMessage(id: string): Promise<boolean> {
  const db = await getDatabase()

  const result = await db.query(`DELETE FROM messages WHERE id = $1 RETURNING id`, [id])

  return result.rows.length > 0
}

/**
 * Delete all messages in a thread
 */
export async function deleteThreadMessages(threadId: string): Promise<number> {
  const db = await getDatabase()

  const result = await db.query(`DELETE FROM messages WHERE thread_id = $1 RETURNING id`, [
    threadId,
  ])

  return result.rows.length
}

/**
 * Get message count for a thread
 */
export async function getMessageCount(threadId: string): Promise<number> {
  const db = await getDatabase()

  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*) as count FROM messages WHERE thread_id = $1`,
    [threadId]
  )

  return result.rows.length > 0 ? parseInt(result.rows[0]!.count, 10) : 0
}
