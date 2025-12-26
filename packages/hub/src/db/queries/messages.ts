/**
 * Database queries for messages
 *
 * Updated to use Drizzle ORM with outbox pattern for reliable event publication.
 * Phase 4 of migration plan: Hub Outbox Publisher
 */

import type { CreateMessageInput, Message, MessageRole } from '@remy/core'
import { generateMessageId } from '@remy/core'
import { stateSchema } from '@remy/core/state/schema'
import { asc, eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { messages, outbox } from '../drizzle-schema'

/**
 * Database row type for messages (snake_case)
 * Drizzle stores dates as ISO strings in SQLite text columns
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
 * NOTE: These functions use a temporary global db instance (set by setMessagesDatabase).
 * This allows gradual migration from LiveStore to Drizzle.
 */

let _globalDb: HubDatabase | null = null

/**
 * Temporary function to set the database instance.
 * This allows gradual migration from LiveStore to Drizzle.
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
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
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

  // Transaction: insert message + outbox event
  const result = db.transaction((tx) => {
    // Insert message
    tx.insert(messages).values(messageData).run()

    // Create State Protocol event using the schema helpers
    const event = stateSchema.messages.insert({
      value: messageData,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return messageData
  })

  return rowToMessage(result)
}

/**
 * Get a message by ID
 */
export function getMessage(id: string): Message | null {
  const db = getDb()
  const row = db.select().from(messages).where(eq(messages.id, id)).get()
  return row ? rowToMessage(row) : null
}

/**
 * List messages in a thread
 */
export function listMessages(threadId: string): Message[] {
  const db = getDb()

  const rows = db
    .select()
    .from(messages)
    .where(eq(messages.thread_id, threadId))
    .orderBy(asc(messages.created_at))
    .all()

  return rows.map(rowToMessage)
}

/**
 * List messages with pagination
 */
export function listMessagesPaginated(
  threadId: string,
  options?: { limit?: number; offset?: number }
): Message[] {
  const db = getDb()
  const limit = options?.limit ?? 50
  const offset = options?.offset ?? 0

  const rows = db
    .select()
    .from(messages)
    .where(eq(messages.thread_id, threadId))
    .orderBy(asc(messages.created_at))
    .limit(limit)
    .offset(offset)
    .all()

  return rows.map(rowToMessage)
}

/**
 * Delete a message
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function deleteMessage(id: string): Promise<boolean> {
  const db = getDb()

  const result = db.transaction((tx) => {
    // Get current message
    const current = tx.select().from(messages).where(eq(messages.id, id)).get()
    if (!current) {
      return false
    }

    // Delete message
    tx.delete(messages).where(eq(messages.id, id)).run()

    // Create State Protocol event
    const event = stateSchema.messages.delete({
      value: current,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return true
  })

  return result
}

/**
 * Delete all messages in a thread
 */
export async function deleteThreadMessages(threadId: string): Promise<number> {
  const db = getDb()

  const result = db.transaction((tx) => {
    // Get all messages for the thread
    const threadMessages = tx.select().from(messages).where(eq(messages.thread_id, threadId)).all()

    if (threadMessages.length === 0) {
      return 0
    }

    // Delete all messages
    tx.delete(messages).where(eq(messages.thread_id, threadId)).run()

    // Create State Protocol events for each message
    for (const msg of threadMessages) {
      const event = stateSchema.messages.delete({
        value: msg,
      })

      tx.insert(outbox)
        .values({
          stream_name: 'state:default',
          event_json: JSON.stringify(event),
        })
        .run()
    }

    return threadMessages.length
  })

  return result
}

/**
 * Get message count for a thread
 */
export function getMessageCount(threadId: string): number {
  const db = getDb()

  const rows = db.select().from(messages).where(eq(messages.thread_id, threadId)).all()

  return rows.length
}
