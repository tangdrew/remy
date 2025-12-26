/**
 * Database queries for messages
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { commitWithSync, events, firstOrNull, getStore, tables } from '../client'

/**
 * Database row type for messages (snake_case from SQL)
 * LiveStore stores dates as ISO strings in SQLite text columns
 */
interface MessageRow {
  readonly id: string
  readonly thread_id: string
  readonly role: string
  readonly content: string
  readonly created_at: string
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
 * Create a new message
 */
export async function createMessage(input: CreateMessageInput): Promise<Message> {
  const store = await getStore()
  const id = input.id || generateMessageId()

  // Commit the event (with sync log)
  await commitWithSync(
    store,
    events.messageCreated({
      id,
      thread_id: input.threadId,
      role: input.role,
      content: input.content,
      created_at: new Date().toISOString(),
    })
  )

  // Query to get the created message
  const results = store.query(tables.messages.where({ id }).limit(1))
  const result = firstOrNull(results)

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

  const results = store.query(tables.messages.where({ id }).limit(1))
  const result = firstOrNull(results)

  return result ? rowToMessage(result) : null
}

/**
 * List messages in a thread
 */
export async function listMessages(threadId: string): Promise<Message[]> {
  const store = await getStore()

  const results = store.query(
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
  const allResults = store.query(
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
  const existingRows = store.query(tables.messages.where({ id }).limit(1))
  const existing = firstOrNull(existingRows)

  if (!existing) {
    return false
  }

  // Commit delete event (with sync log)
  await commitWithSync(store, events.messageDeleted({ id }))

  return true
}

/**
 * Delete all messages in a thread
 */
export async function deleteThreadMessages(threadId: string): Promise<number> {
  const store = await getStore()

  // Get all messages for the thread
  const messages = store.query(tables.messages.where({ thread_id: threadId }))

  // Commit delete event for each message (with sync log)
  for (const message of messages) {
    await commitWithSync(store, events.messageDeleted({ id: message.id }))
  }

  return messages.length
}

/**
 * Get message count for a thread
 */
export async function getMessageCount(threadId: string): Promise<number> {
  const store = await getStore()

  // LiveStore may not support .count() directly - use length instead
  const messages = store.query(tables.messages.where({ thread_id: threadId }))

  return messages.length
}
