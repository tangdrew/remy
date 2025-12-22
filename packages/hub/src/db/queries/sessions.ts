/**
 * Database queries for session mappings
 * Maps OpenCode session IDs to Remy thread IDs
 */

import { generateId } from "@remy/core";
import { getDatabase } from "../client";

/**
 * Database row type for session_mappings (snake_case from SQL)
 */
interface SessionMappingRow {
  id: string;
  thread_id: string;
  opencode_session_id: string;
  created_at: string;
  updated_at: string;
}

/**
 * Session mapping type
 */
export interface SessionMapping {
  id: string;
  threadId: string;
  opencodeSessionId: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Convert database row to SessionMapping type
 */
function rowToSessionMapping(row: SessionMappingRow): SessionMapping {
  return {
    id: row.id,
    threadId: row.thread_id,
    opencodeSessionId: row.opencode_session_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Link an OpenCode session to a Remy thread
 */
export async function linkSessionToThread(
  threadId: string,
  sessionId: string,
): Promise<SessionMapping> {
  const db = await getDatabase();
  const id = generateId("sm_" as any); // Session mapping ID prefix

  const result = await db.query<SessionMappingRow>(
    `INSERT INTO session_mappings (id, thread_id, opencode_session_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (opencode_session_id) 
     DO UPDATE SET thread_id = $2, updated_at = NOW()
     RETURNING *`,
    [id, threadId, sessionId],
  );

  if (result.rows.length === 0) {
    throw new Error("Failed to link session to thread");
  }

  return rowToSessionMapping(result.rows[0]!);
}

/**
 * Get session mapping for a thread
 */
export async function getSessionForThread(
  threadId: string,
): Promise<SessionMapping | null> {
  const db = await getDatabase();

  const result = await db.query<SessionMappingRow>(
    `SELECT * FROM session_mappings WHERE thread_id = $1`,
    [threadId],
  );

  return result.rows.length > 0 ? rowToSessionMapping(result.rows[0]!) : null;
}

/**
 * Get thread ID for an OpenCode session
 */
export async function getThreadForSession(
  sessionId: string,
): Promise<SessionMapping | null> {
  const db = await getDatabase();

  const result = await db.query<SessionMappingRow>(
    `SELECT * FROM session_mappings WHERE opencode_session_id = $1`,
    [sessionId],
  );

  return result.rows.length > 0 ? rowToSessionMapping(result.rows[0]!) : null;
}

/**
 * Unlink a session mapping
 */
export async function unlinkSession(sessionId: string): Promise<boolean> {
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM session_mappings WHERE opencode_session_id = $1 RETURNING id`,
    [sessionId],
  );

  return result.rows.length > 0;
}

/**
 * List all session mappings
 */
export async function listSessionMappings(): Promise<SessionMapping[]> {
  const db = await getDatabase();

  const result = await db.query<SessionMappingRow>(
    `SELECT * FROM session_mappings ORDER BY created_at DESC`,
  );

  return result.rows.map(rowToSessionMapping);
}
