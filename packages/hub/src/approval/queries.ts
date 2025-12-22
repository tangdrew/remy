/**
 * Database queries for approvals
 */

import type { Approval, ApprovalStatus, CreateApprovalInput, UpdateApprovalInput } from '@remy/core'
import { generateApprovalId } from '@remy/core'
import { getDatabase } from '../db/client'

/**
 * Database row type for approvals (snake_case from SQL)
 */
interface ApprovalRow {
  id: string
  thread_id: string
  call_id: string
  tool: string
  arguments: unknown
  summary: string | null
  status: ApprovalStatus
  decided_by: string | null
  decided_at: string | null
  expires_at: string | null
  created_at: string
}

/**
 * Convert database row to Approval type
 */
function rowToApproval(row: ApprovalRow): Approval {
  return {
    id: row.id,
    threadId: row.thread_id,
    callId: row.call_id,
    tool: row.tool,
    arguments: row.arguments,
    summary: row.summary,
    status: row.status,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Create a new approval
 */
export async function createApproval(input: CreateApprovalInput): Promise<Approval> {
  const db = await getDatabase()
  const id = input.id || generateApprovalId()

  const result = await db.query<ApprovalRow>(
    `INSERT INTO approvals (id, thread_id, call_id, tool, arguments, summary, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      id,
      input.threadId,
      input.callId,
      input.tool,
      JSON.stringify(input.arguments),
      input.summary || null,
      input.expiresAt ? input.expiresAt.toISOString() : null,
    ]
  )

  if (result.rows.length === 0) {
    throw new Error('Failed to create approval')
  }

  return rowToApproval(result.rows[0]!)
}

/**
 * Get an approval by ID
 */
export async function getApproval(id: string): Promise<Approval | null> {
  const db = await getDatabase()

  const result = await db.query<ApprovalRow>(`SELECT * FROM approvals WHERE id = $1`, [id])

  return result.rows.length > 0 ? rowToApproval(result.rows[0]!) : null
}

/**
 * Get approval by call ID
 */
export async function getApprovalByCallId(callId: string): Promise<Approval | null> {
  const db = await getDatabase()

  const result = await db.query<ApprovalRow>(`SELECT * FROM approvals WHERE call_id = $1`, [callId])

  return result.rows.length > 0 ? rowToApproval(result.rows[0]!) : null
}

/**
 * List approvals for a thread
 */
export async function listApprovals(threadId: string): Promise<Approval[]> {
  const db = await getDatabase()

  const result = await db.query<ApprovalRow>(
    `SELECT * FROM approvals 
     WHERE thread_id = $1 
     ORDER BY created_at DESC`,
    [threadId]
  )

  return result.rows.map(rowToApproval)
}

/**
 * List approvals by status
 */
export async function listApprovalsByStatus(status: ApprovalStatus): Promise<Approval[]> {
  const db = await getDatabase()

  const result = await db.query<ApprovalRow>(
    `SELECT * FROM approvals 
     WHERE status = $1 
     ORDER BY created_at ASC`,
    [status]
  )

  return result.rows.map(rowToApproval)
}

/**
 * Update an approval
 */
export async function updateApproval(
  id: string,
  input: UpdateApprovalInput
): Promise<Approval | null> {
  const db = await getDatabase()

  const updates: string[] = []
  const params: any[] = []
  let paramIndex = 1

  if (input.status !== undefined) {
    updates.push(`status = $${paramIndex++}`)
    params.push(input.status)
  }

  if (input.decidedBy !== undefined) {
    updates.push(`decided_by = $${paramIndex++}`)
    params.push(input.decidedBy)
  }

  if (input.decidedAt !== undefined) {
    updates.push(`decided_at = $${paramIndex++}`)
    params.push(input.decidedAt.toISOString())
  }

  if (updates.length === 0) {
    // No updates, just return the existing approval
    return getApproval(id)
  }

  params.push(id)

  const result = await db.query<ApprovalRow>(
    `UPDATE approvals
     SET ${updates.join(', ')}
     WHERE id = $${paramIndex}
     RETURNING *`,
    params
  )

  return result.rows.length > 0 ? rowToApproval(result.rows[0]!) : null
}

/**
 * Delete an approval
 */
export async function deleteApproval(id: string): Promise<boolean> {
  const db = await getDatabase()

  const result = await db.query(`DELETE FROM approvals WHERE id = $1 RETURNING id`, [id])

  return result.rows.length > 0
}

/**
 * Get pending approvals (oldest first)
 */
export async function getPendingApprovals(limit?: number): Promise<Approval[]> {
  const db = await getDatabase()

  const sql = `SELECT * FROM approvals 
     WHERE status = 'pending' 
     ORDER BY created_at ASC${limit ? ` LIMIT $1` : ''}`

  const params = limit ? [limit] : []

  const result = await db.query<ApprovalRow>(sql, params)

  return result.rows.map(rowToApproval)
}

/**
 * Get expired pending approvals
 */
export async function getExpiredApprovals(): Promise<Approval[]> {
  const db = await getDatabase()

  const result = await db.query<ApprovalRow>(
    `SELECT * FROM approvals 
     WHERE status = 'pending' 
       AND expires_at IS NOT NULL 
       AND expires_at < NOW()
     ORDER BY expires_at ASC`
  )

  return result.rows.map(rowToApproval)
}

/**
 * Mark expired approvals
 */
export async function markExpiredApprovals(): Promise<number> {
  const db = await getDatabase()

  const result = await db.query(
    `UPDATE approvals
     SET status = 'expired'
     WHERE status = 'pending' 
       AND expires_at IS NOT NULL 
       AND expires_at < NOW()
     RETURNING id`
  )

  return result.rows.length
}
