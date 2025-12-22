/**
 * Database queries for tool calls
 */

import type {
  CreateToolCallInput,
  ToolCall,
  ToolCallStatus,
  UpdateToolCallInput,
} from "@remy/core";
import { generateToolCallId } from "@remy/core";
import { getDatabase } from "../client";

/**
 * Database row type for tool calls (snake_case from SQL)
 */
interface ToolCallRow {
  id: string;
  thread_id: string;
  tool: string;
  arguments: unknown;
  worker_id: string | null;
  status: ToolCallStatus;
  result: unknown | null;
  error: unknown | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

/**
 * Convert database row to ToolCall type
 */
function rowToToolCall(row: ToolCallRow): ToolCall {
  return {
    id: row.id,
    threadId: row.thread_id,
    tool: row.tool,
    arguments: row.arguments,
    workerId: row.worker_id,
    status: row.status,
    result: row.result,
    error: row.error,
    startedAt: row.started_at ? new Date(row.started_at) : null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: new Date(row.created_at),
  };
}

/**
 * Create a new tool call
 */
export async function createToolCall(
  input: CreateToolCallInput,
): Promise<ToolCall> {
  const db = await getDatabase();
  const id = input.id || generateToolCallId();

  const result = await db.query<ToolCallRow>(
    `INSERT INTO tool_calls (id, thread_id, tool, arguments, worker_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      id,
      input.threadId,
      input.tool,
      JSON.stringify(input.arguments),
      input.workerId || null,
    ],
  );

  if (result.rows.length === 0) {
    throw new Error("Failed to create tool call");
  }

  return rowToToolCall(result.rows[0]!);
}

/**
 * Get a tool call by ID
 */
export async function getToolCall(id: string): Promise<ToolCall | null> {
  const db = await getDatabase();

  const result = await db.query<ToolCallRow>(
    `SELECT * FROM tool_calls WHERE id = $1`,
    [id],
  );

  return result.rows.length > 0 ? rowToToolCall(result.rows[0]!) : null;
}

/**
 * List tool calls for a thread
 */
export async function listToolCalls(threadId: string): Promise<ToolCall[]> {
  const db = await getDatabase();

  const result = await db.query<ToolCallRow>(
    `SELECT * FROM tool_calls 
     WHERE thread_id = $1 
     ORDER BY created_at ASC`,
    [threadId],
  );

  return result.rows.map(rowToToolCall);
}

/**
 * List tool calls by status
 */
export async function listToolCallsByStatus(
  status: ToolCallStatus,
): Promise<ToolCall[]> {
  const db = await getDatabase();

  const result = await db.query<ToolCallRow>(
    `SELECT * FROM tool_calls 
     WHERE status = $1 
     ORDER BY created_at ASC`,
    [status],
  );

  return result.rows.map(rowToToolCall);
}

/**
 * List tool calls by worker
 */
export async function listToolCallsByWorker(
  workerId: string,
): Promise<ToolCall[]> {
  const db = await getDatabase();

  const result = await db.query<ToolCallRow>(
    `SELECT * FROM tool_calls 
     WHERE worker_id = $1 
     ORDER BY created_at DESC`,
    [workerId],
  );

  return result.rows.map(rowToToolCall);
}

/**
 * Update a tool call
 */
export async function updateToolCall(
  id: string,
  input: UpdateToolCallInput,
): Promise<ToolCall | null> {
  const db = await getDatabase();

  const updates: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (input.workerId !== undefined) {
    updates.push(`worker_id = $${paramIndex++}`);
    params.push(input.workerId);
  }

  if (input.status !== undefined) {
    updates.push(`status = $${paramIndex++}`);
    params.push(input.status);
  }

  if (input.result !== undefined) {
    updates.push(`result = $${paramIndex++}`);
    params.push(JSON.stringify(input.result));
  }

  if (input.error !== undefined) {
    updates.push(`error = $${paramIndex++}`);
    params.push(JSON.stringify(input.error));
  }

  if (input.startedAt !== undefined) {
    updates.push(`started_at = $${paramIndex++}`);
    params.push(input.startedAt.toISOString());
  }

  if (input.completedAt !== undefined) {
    updates.push(`completed_at = $${paramIndex++}`);
    params.push(input.completedAt.toISOString());
  }

  if (updates.length === 0) {
    // No updates, just return the existing tool call
    return getToolCall(id);
  }

  params.push(id);

  const result = await db.query<ToolCallRow>(
    `UPDATE tool_calls
     SET ${updates.join(", ")}
     WHERE id = $${paramIndex}
     RETURNING *`,
    params,
  );

  return result.rows.length > 0 ? rowToToolCall(result.rows[0]!) : null;
}

/**
 * Delete a tool call
 */
export async function deleteToolCall(id: string): Promise<boolean> {
  const db = await getDatabase();

  const result = await db.query(
    `DELETE FROM tool_calls WHERE id = $1 RETURNING id`,
    [id],
  );

  return result.rows.length > 0;
}

/**
 * Get pending tool calls (oldest first)
 */
export async function getPendingToolCalls(limit?: number): Promise<ToolCall[]> {
  const db = await getDatabase();

  const sql = `SELECT * FROM tool_calls 
     WHERE status = 'pending' 
     ORDER BY created_at ASC${limit ? ` LIMIT $1` : ""}`;

  const params = limit ? [limit] : [];

  const result = await db.query<ToolCallRow>(sql, params);

  return result.rows.map(rowToToolCall);
}

/**
 * Claim a pending tool call for a worker
 */
export async function claimToolCall(
  id: string,
  workerId: string,
): Promise<ToolCall | null> {
  const db = await getDatabase();

  const result = await db.query<ToolCallRow>(
    `UPDATE tool_calls
     SET worker_id = $1, status = 'running', started_at = NOW()
     WHERE id = $2 AND status = 'pending'
     RETURNING *`,
    [workerId, id],
  );

  return result.rows.length > 0 ? rowToToolCall(result.rows[0]!) : null;
}

/**
 * Complete a tool call with success
 */
export async function completeToolCall(
  id: string,
  result: unknown,
): Promise<ToolCall | null> {
  const db = await getDatabase();

  const queryResult = await db.query<ToolCallRow>(
    `UPDATE tool_calls
     SET status = 'completed', result = $1, completed_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [JSON.stringify(result), id],
  );

  return queryResult.rows.length > 0
    ? rowToToolCall(queryResult.rows[0]!)
    : null;
}

/**
 * Fail a tool call with error
 */
export async function failToolCall(
  id: string,
  error: unknown,
): Promise<ToolCall | null> {
  const db = await getDatabase();

  const queryResult = await db.query<ToolCallRow>(
    `UPDATE tool_calls
     SET status = 'failed', error = $1, completed_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [JSON.stringify(error), id],
  );

  return queryResult.rows.length > 0
    ? rowToToolCall(queryResult.rows[0]!)
    : null;
}

/**
 * Cancel all pending tool calls for a thread
 * Used when a thread is cancelled to clean up any pending work
 */
export async function cancelThreadToolCalls(threadId: string): Promise<number> {
  const db = await getDatabase();

  const result = await db.query(
    `UPDATE tool_calls
     SET status = 'failed', 
         error = $1,
         completed_at = NOW()
     WHERE thread_id = $2 
       AND status = 'pending'
     RETURNING id`,
    [JSON.stringify({ message: "Thread cancelled" }), threadId],
  );

  return result.rows.length;
}
