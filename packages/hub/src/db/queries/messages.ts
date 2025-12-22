/**
 * Database queries for messages
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { events, getStore, tables } from '../client'

/**
 * Database row type for messages (snake_case from SQL)
 * LiveStore returns Date objects for datetime columns
 */
interface MessageRow {
  id: string
  thread_id: string
  role: string
  content: string
  created_at: Date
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
    createdAt: row.created_at,
  }
}

/**
 * Create a new message
 */
export async function createMessage(input: CreateMessageInput): Promise<Message> {
  const store = await getStore()
  const id = input.id || generateMessageId()

  // Commit the event
  await store.commit(
    events.messageCreated({
      id,
      thread_id: input.threadId,
      role: input.role,
      content: input.content,
      created_at: new Date().toISOString(),
    })
  )

  // Query to get the created message
  const result = await store.query(tables.messages.where({ id }).first())

  if (!result) {
    throw new Error('Failed to create message')
  }

  return rowToMessage(result)
}

/**
 * Get a message by ID
 */
export async function getMessage(id: string): Promise<Message | null> {
  const store = await getStore()

  const result = await store.query(tables.messages.where({ id }).first())

  return result ? rowToMessage(result) : null
}

/**
 * List messages in a thread
 */
export async function listMessages(threadId: string): Promise<Message[]> {
  const store = await getStore()

  const results = await store.query(
    tables.messages.where({ thread_id: threadId }).orderBy('created_at', 'asc')
  )

  return results.map(rowToMessage)
}

/**
 * List messages with pagination
 */
export async function listMessagesPaginated(
  threadId: string,
  options?: { limit?: number; offset?: number }
): Promise<Message[]> {
  const store = await getStore()
  const limit = options?.limit ?? 50
  const offset = options?.offset ?? 0

  // Get all messages for the thread
  const allResults = await store.query(
    tables.messages.where({ thread_id: threadId }).orderBy('created_at', 'asc')
  )

  // Apply pagination in memory (LiveStore query builder doesn't support offset)
  const paginated = allResults.slice(offset, offset + limit)

  return paginated.map(rowToMessage)
}

/**
 * Delete a message
 */
export async function deleteMessage(id: string): Promise<boolean> {
  const store = await getStore()

  // Check if message exists before deleting
  const existing = await store.query(tables.messages.where({ id }).first())

  if (!existing) {
    return false
  }

  // Commit delete event
  await store.commit(events.messageDeleted({ id }))

  return true
}

/**
 * Delete all messages in a thread
 */
export async function deleteThreadMessages(threadId: string): Promise<number> {
  const store = await getStore()

  // Get all messages for the thread
  const messages = await store.query(tables.messages.where({ thread_id: threadId }))

  // Commit delete event for each message
  for (const message of messages) {
    await store.commit(events.messageDeleted({ id: message.id }))
  }

  return messages.length
}

/**
 * Get message count for a thread
 */
export async function getMessageCount(threadId: string): Promise<number> {
  const store = await getStore()

  const count = await store.query(tables.messages.where({ thread_id: threadId }).count())

  return count
}
