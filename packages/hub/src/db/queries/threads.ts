/**
 * Database queries for threads
 */

import type {
  CreateThreadInput,
  Thread,
  ThreadStatus,
  UpdateThreadInput,
} from "@remy/core";
import { generateThreadId } from "@remy/core";
import { getDatabase } from "../client";

/**
 * Database row type for threads (snake_case from SQL)
 */
interface ThreadRow {
  id: string;
  title: string | null;
  status: ThreadStatus;
  source_type: string;
  source_id: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Convert database row to Thread type
 */
function rowToThread(row: ThreadRow): Thread {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    sourceType: row.source_type as Thread["sourceType"],
    sourceId: row.source_id,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Create a new thread
 */
export async function createThread(input: CreateThreadInput): Promise<Thread> {
  const db = await getDatabase();
  const id = input.id || generateThreadId();

  const result = await db.query<ThreadRow>(
    `INSERT INTO threads (id, title, source_type, source_id)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [id, input.title || null, input.sourceType, input.sourceId || null],
  );

  if (result.rows.length === 0) {
    throw new Error("Failed to create thread");
  }

  return rowToThread(result.rows[0]!);
}

/**
 * Get a thread by ID
 */
export async function getThread(id: string): Promise<Thread | null> {
  const db = await getDatabase();

  const result = await db.query<ThreadRow>(
    `SELECT * FROM threads WHERE id = $1`,
    [id],
  );

  return result.rows.length > 0 ? rowToThread(result.rows[0]!) : null;
}

/**
 * List all threads with optional status filter
 */
export async function listThreads(status?: ThreadStatus): Promise<Thread[]> {
  const db = await getDatabase();

  let sql = "SELECT * FROM threads";
  const params: any[] = [];

  if (status) {
    sql += " WHERE status = $1";
    params.push(status);
  }

  sql += " ORDER BY created_at DESC";

  const result = await db.query<ThreadRow>(sql, params);

  return result.rows.map(rowToThread);
}

/**
 * Update a thread
 */
export async function updateThread(
  id: string,
  input: UpdateThreadInput,
): Promise<Thread | null> {
  const db = await getDatabase();

  const updates: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (input.title !== undefined) {
    updates.push(`title = $${paramIndex++}`);
    params.push(input.title);
  }

  if (input.status !== undefined) {
    updates.push(`status = $${paramIndex++}`);
    params.push(input.status);
  }

  if (updates.length === 0) {
    // No updates, just return the existing thread
    return getThread(id);
  }

  updates.push(`updated_at = NOW()`);
  params.push(id);

  const result = await db.query<ThreadRow>(
    `UPDATE threads
     SET ${updates.join(", ")}
     WHERE id = $${paramIndex}
     RETURNING *`,
    params,
  );

  return result.rows.length > 0 ? rowToThread(result.rows[0]!) : null;
}

/**
 * Delete a thread (also deletes messages and tool calls via CASCADE)
 */
export async function deleteThread(id: string): Promise<boolean> {
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM threads WHERE id = $1 RETURNING id`,
    [id],
  );

  return result.rows.length > 0;
}

/**
 * Get threads by source
 */
export async function getThreadsBySource(
  sourceType: Thread["sourceType"],
  sourceId: string,
): Promise<Thread[]> {
  const db = await getDatabase();

  const result = await db.query<ThreadRow>(
    `SELECT * FROM threads 
     WHERE source_type = $1 AND source_id = $2
     ORDER BY created_at DESC`,
    [sourceType, sourceId],
  );

  return result.rows.map(rowToThread);
}

/**
 * Update thread status only
 * Convenience function for status transitions (active -> completed/cancelled/error)
 */
export async function updateThreadStatus(
  id: string,
  status: ThreadStatus,
): Promise<Thread | null> {
  const db = await getDatabase();

  const result = await db.query<ThreadRow>(
    `UPDATE threads
     SET status = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [status, id],
  );

  return result.rows.length > 0 ? rowToThread(result.rows[0]!) : null;
}
