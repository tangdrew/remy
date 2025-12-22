/**
 * Database queries for session mappings
 * Maps OpenCode session IDs to Remy thread IDs
 */

import { generateId } from '@remy/core'
import { events, getCurrentStore, tables } from '../client'

/**
 * Session mapping type
 */
export interface SessionMapping {
  id: string
  threadId: string
  opencodeSessionId: string
  createdAt: Date
  updatedAt: Date
}

/**
 * Link an OpenCode session to a Remy thread
 * Implements upsert: if session already linked, updates the thread_id
 */
export async function linkSessionToThread(
  threadId: string,
  sessionId: string
): Promise<SessionMapping> {
  const store = getCurrentStore()

  // Check if a mapping already exists for this session
  const existing = await store.query(
    tables.session_mappings.where({ opencode_session_id: sessionId }).first()
  )

  const now = new Date().toISOString()

  if (existing) {
    // Delete existing mapping first
    await store.commit(events.sessionUnlinked({ id: existing.id }))

    // Then create new one with updated thread_id
    const createdAt =
      existing.created_at instanceof Date ? existing.created_at.toISOString() : existing.created_at

    await store.commit(
      events.sessionLinked({
        id: existing.id,
        thread_id: threadId,
        opencode_session_id: sessionId,
        created_at: createdAt,
        updated_at: now,
      })
    )

    return {
      id: existing.id,
      threadId,
      opencodeSessionId: sessionId,
      createdAt:
        existing.created_at instanceof Date ? existing.created_at : new Date(existing.created_at),
      updatedAt: new Date(now),
    }
  } else {
    // Create new mapping
    const id = generateId('sm_') // Session mapping ID prefix

    await store.commit(
      events.sessionLinked({
        id,
        thread_id: threadId,
        opencode_session_id: sessionId,
        created_at: now,
        updated_at: now,
      })
    )

    return {
      id,
      threadId,
      opencodeSessionId: sessionId,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    }
  }
}

/**
 * Get session mapping for a thread
 */
export async function getSessionForThread(threadId: string): Promise<SessionMapping | null> {
  const store = getCurrentStore()

  const result = await store.query(tables.session_mappings.where({ thread_id: threadId }).first())

  if (!result) {
    return null
  }

  return {
    id: result.id,
    threadId: result.thread_id,
    opencodeSessionId: result.opencode_session_id,
    createdAt: new Date(result.created_at),
    updatedAt: new Date(result.updated_at),
  }
}

/**
 * Get thread ID for an OpenCode session
 */
export async function getThreadForSession(sessionId: string): Promise<SessionMapping | null> {
  const store = getCurrentStore()

  const result = await store.query(
    tables.session_mappings.where({ opencode_session_id: sessionId }).first()
  )

  if (!result) {
    return null
  }

  return {
    id: result.id,
    threadId: result.thread_id,
    opencodeSessionId: result.opencode_session_id,
    createdAt: new Date(result.created_at),
    updatedAt: new Date(result.updated_at),
  }
}

/**
 * Unlink a session mapping
 */
export async function unlinkSession(sessionId: string): Promise<boolean> {
  const store = getCurrentStore()

  // Find the session mapping first
  const result = await store.query(
    tables.session_mappings.where({ opencode_session_id: sessionId }).first()
  )

  if (!result) {
    return false
  }

  // Delete it
  await store.commit(events.sessionUnlinked({ id: result.id }))

  return true
}

/**
 * List all session mappings
 */
export async function listSessionMappings(): Promise<SessionMapping[]> {
  const store = getCurrentStore()

  const results = await store.query(tables.session_mappings.orderBy('created_at', 'desc'))

  return results.map((row) => ({
    id: row.id,
    threadId: row.thread_id,
    opencodeSessionId: row.opencode_session_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }))
}
