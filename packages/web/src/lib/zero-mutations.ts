/**
 * Zero Mutations for Remy Web Client
 *
 * Client-side mutations for Zero sync.
 * Used to insert optimistic updates that sync to the server.
 */

import type { Zero } from "@rocicorp/zero"
import type { Schema } from "../../../hub/src/db/zero-schema.generated"

/**
 * Generate a unique ID with the given prefix
 * Uses crypto.randomUUID for browser compatibility
 * @param prefix - The prefix to use (e.g., 'msg', 'part')
 * @returns A unique ID string like 'msg_abc123...'
 */
export function generateId(prefix: string): string {
  // Use crypto.randomUUID and strip hyphens for compact IDs
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
}

/**
 * Type for Zero client with CRUD mutations
 * The generated schema has enableLegacyMutators: false, but zero-cache
 * still supports CRUD mutations via Postgres replication.
 */
type ZeroWithMutations = Zero<Schema> & {
  mutate: {
    messages: {
      insert: (row: {
        id: string
        thread_id: string
        role: string
        content: string
        status: string
        created_at: number
      }) => Promise<void>
    }
    messageParts: {
      insert: (row: {
        id: string
        message_id: string
        part_index: number
        type: string
        status: string
        content: string
        created_at: number
      }) => Promise<void>
    }
  }
}

/**
 * Send a message and create assistant placeholder
 *
 * Creates:
 * 1. User message with status 'completed'
 * 2. User text part with content
 * 3. Assistant message placeholder with status 'streaming'
 *
 * After calling this, the client should:
 * 1. POST /threads/:id/run with assistantMessageId
 * 2. Connect to GET /messages/:assistantMessageId/stream SSE endpoint
 *
 * @param zero - Zero client instance
 * @param threadId - Thread ID to add messages to
 * @param content - User message content
 * @returns Object with userMessageId and assistantMessageId
 */
export async function sendMessage(
  zero: Zero<Schema>,
  threadId: string,
  content: string
): Promise<{ userMessageId: string; assistantMessageId: string }> {
  const userMessageId = generateId('msg')
  const assistantMessageId = generateId('msg')
  const userPartId = generateId('part')
  const now = Date.now()

  // Cast to our extended type for CRUD mutations
  const z = zero as ZeroWithMutations

  // Insert user message
  await z.mutate.messages.insert({
    id: userMessageId,
    thread_id: threadId,
    role: 'user',
    content: '', // Content stored in parts
    status: 'completed',
    created_at: now,
  })

  // Insert user message text part
  await z.mutate.messageParts.insert({
    id: userPartId,
    message_id: userMessageId,
    part_index: 0,
    type: 'text',
    status: 'completed',
    content,
    created_at: now,
  })

  // Insert assistant message placeholder
  await z.mutate.messages.insert({
    id: assistantMessageId,
    thread_id: threadId,
    role: 'assistant',
    content: '', // Content will be streamed via SSE
    status: 'streaming',
    created_at: now,
  })

  return { userMessageId, assistantMessageId }
}
