/**
 * Session sync - Maps OpenCode sessions to Remy threads
 *
 * Maintains the mapping between OpenCode session IDs and Remy thread IDs,
 * and syncs messages from OpenCode to our PGlite database.
 */

import type { Database } from "../db/client.js";

/**
 * Database row for session mapping table
 */
interface SessionMappingRow {
  thread_id: string;
  session_id: string;
  created_at: string;
}

/**
 * Get OpenCode session ID for a Remy thread
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @returns OpenCode session ID or null if not found
 */
export async function getSessionForThread(
  db: Database,
  threadId: string,
): Promise<string | null> {
  const result = await db.query<SessionMappingRow>(
    `SELECT session_id FROM opencode_sessions WHERE thread_id = $1`,
    [threadId],
  );

  return result.rows.length > 0 ? result.rows[0]!.session_id : null;
}

/**
 * Get Remy thread ID for an OpenCode session
 *
 * @param db - Database instance
 * @param sessionId - OpenCode session ID
 * @returns Remy thread ID or null if not found
 */
export async function getThreadForSession(
  db: Database,
  sessionId: string,
): Promise<string | null> {
  const result = await db.query<SessionMappingRow>(
    `SELECT thread_id FROM opencode_sessions WHERE session_id = $1`,
    [sessionId],
  );

  return result.rows.length > 0 ? result.rows[0]!.thread_id : null;
}

/**
 * Link an OpenCode session to a Remy thread
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @param sessionId - OpenCode session ID
 */
export async function linkSessionToThread(
  db: Database,
  threadId: string,
  sessionId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO opencode_sessions (thread_id, session_id)
     VALUES ($1, $2)
     ON CONFLICT (thread_id) DO UPDATE SET session_id = $2`,
    [threadId, sessionId],
  );
}

/**
 * OpenCode message format (simplified)
 */
interface OpencodeMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: Array<{ type: string; text?: string; [key: string]: any }>;
  createdAt?: string;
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
  db: Database,
  threadId: string,
  message: OpencodeMessage,
): Promise<void> {
  // Extract text from all text parts
  const textParts = message.parts.filter((p) => p.type === "text" && p.text);
  const content = textParts.map((p) => p.text).join("\n");

  if (!content) {
    // No text content to sync
    return;
  }

  // Insert message into database
  await db.query(
    `INSERT INTO messages (id, thread_id, role, content, created_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET content = $4`,
    [
      message.id,
      threadId,
      message.role,
      content,
      message.createdAt || new Date().toISOString(),
    ],
  );
}

/**
 * Sync multiple messages in a batch
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 * @param messages - Array of OpenCode messages
 */
export async function syncMessages(
  db: Database,
  threadId: string,
  messages: OpencodeMessage[],
): Promise<void> {
  for (const message of messages) {
    await syncMessage(db, threadId, message);
  }
}

/**
 * Delete session mapping when thread is deleted
 *
 * @param db - Database instance
 * @param threadId - Remy thread ID
 */
export async function unlinkSession(
  db: Database,
  threadId: string,
): Promise<void> {
  await db.query(`DELETE FROM opencode_sessions WHERE thread_id = $1`, [
    threadId,
  ]);
}
