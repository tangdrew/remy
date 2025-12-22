/**
 * Session sync - Maps OpenCode sessions to Remy threads
 *
 * Maintains the mapping between OpenCode session IDs and Remy thread IDs,
 * and syncs messages from OpenCode to our LiveStore database.
 */

import type { Store } from '../db/client.js'
import { events, tables } from '../db/client.js'

/**
 * Database row for session mapping table
 */
interface SessionMappingRow {
  thread_id: string
  opencode_session_id: string
  created_at: string
}

/**
 * Get OpenCode session ID for a Remy thread
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @returns OpenCode session ID or null if not found
 */
export async function getSessionForThread(store: Store, threadId: string): Promise<string | null> {
  const result = store.query(tables.session_mappings.where({ thread_id: threadId }))

  return result.length > 0 && result[0] ? result[0].opencode_session_id : null
}

/**
 * Get Remy thread ID for an OpenCode session
 *
 * @param db - Database instance
 * @param sessionId - OpenCode session ID
 * @returns Remy thread ID or null if not found
 */
export async function getThreadForSession(store: Store, sessionId: string): Promise<string | null> {
  const result = store.query(tables.session_mappings.where({ opencode_session_id: sessionId }))

  return result.length > 0 && result[0] ? result[0].thread_id : null
}

/**
 * Link an OpenCode session to a Remy thread
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @param sessionId - OpenCode session ID
 */
export async function linkSessionToThread(
  store: Store,
  threadId: string,
  sessionId: string
): Promise<void> {
  const { generateSessionMappingId } = await import('@remy/core')
  const now = new Date().toISOString()

  await store.commit(
    events.sessionLinked({
      id: generateSessionMappingId(),
      thread_id: threadId,
      opencode_session_id: sessionId,
      created_at: now,
      updated_at: now,
    })
  )
}

/**
 * OpenCode message format (simplified)
 */
interface OpencodeMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  parts: Array<{ type: string; text?: string; [key: string]: any }>
  createdAt?: string
}

/**
 * Sync an OpenCode message to our database
 *
 * Extracts text content from message parts and stores in messages table.
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @param message - OpenCode message object
 */
export async function syncMessage(
  store: Store,
  threadId: string,
  message: OpencodeMessage
): Promise<boolean> {
  // Extract text from all text parts
  const textParts = message.parts.filter((p) => p.type === 'text' && p.text)
  const content = textParts.map((p) => p.text).join('\n')

  if (!content) {
    // No text content to sync
    console.log(
      `[syncMessage] No text content found in ${message.parts.length} parts, skipping sync`
    )
    return false
  }

  // Insert message using LiveStore event
  await store.commit(
    events.messageCreated({
      id: message.id,
      thread_id: threadId,
      role: message.role,
      content,
      created_at: message.createdAt || new Date().toISOString(),
    })
  )
  return true
}

/**
 * Sync multiple messages in a batch
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @param messages - Array of OpenCode messages
 */
export async function syncMessages(
  store: Store,
  threadId: string,
  messages: OpencodeMessage[]
): Promise<void> {
  for (const message of messages) {
    await syncMessage(store, threadId, message)
  }
}

/**
 * Delete session mapping when thread is deleted
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 */
export async function unlinkSession(store: Store, threadId: string): Promise<void> {
  // Find the session mapping to get the ID
  const result = store.query(tables.session_mappings.where({ thread_id: threadId }))

  if (result.length > 0 && result[0]) {
    await store.commit(events.sessionUnlinked({ id: result[0].id }))
  }
}
