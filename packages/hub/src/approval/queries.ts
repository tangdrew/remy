/**
 * Database queries for approvals
 */

import type { Approval, ApprovalStatus, CreateApprovalInput, UpdateApprovalInput } from '@remy/core'
import { generateApprovalId } from '@remy/core'
import { asc, desc, eq } from 'drizzle-orm'
import { getDb, initDb } from '../db/instance'
import type { HubDatabase } from '../db/drizzle-client'
import { approvals } from '../db/drizzle-schema'

/**
 * Database row type (snake_case)
 * Note: Schema uses part_id (references message_parts.id)
 * We map this to callId for API compatibility during migration
 */
interface ApprovalRow {
  id: string
  thread_id: string
  part_id: string
  tool: string
  arguments: unknown // jsonb column returns unknown in Postgres
  summary: string | null
  status: string
  decided_by: string | null
  decided_at: string | null
  expires_at: string | null
  created_at: string
}

/**
 * Helper to convert database row to Approval type
 */
function rowToApproval(row: ApprovalRow): Approval {
  return {
    id: row.id,
    threadId: row.thread_id,
    callId: row.part_id, // Map part_id to callId for API compatibility
    tool: row.tool,
    arguments: row.arguments as string, // jsonb is already parsed by Postgres driver
    summary: row.summary,
    status: row.status as ApprovalStatus,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * @deprecated Use initDb() from '@remy/hub/db' instead.
 * Kept for backwards compatibility during migration.
 */
export function setApprovalsDatabase(db: HubDatabase): void {
  initDb(db)
}

/**
 * Create a new approval
 */
export async function createApproval(input: CreateApprovalInput): Promise<Approval> {
  const db = getDb()
  const id = input.id || generateApprovalId()
  const now = new Date().toISOString()

  const approvalData = {
    id,
    thread_id: input.threadId,
    part_id: input.callId, // Map callId to part_id in database
    tool: input.tool,
    arguments: input.arguments, // jsonb columns accept objects directly in Postgres
    summary: input.summary || null,
    status: 'pending' as const,
    decided_by: null,
    decided_at: null,
    expires_at: input.expiresAt ? input.expiresAt.toISOString() : null,
    created_at: now,
  }

  await db.insert(approvals).values(approvalData)

  return rowToApproval(approvalData)
}

/**
 * Get an approval by ID
 */
export async function getApproval(id: string): Promise<Approval | null> {
  const db = getDb()
  const [row] = await db.select().from(approvals).where(eq(approvals.id, id)).limit(1)
  return row ? rowToApproval(row) : null
}

/**
 * Get approval by call ID (part_id in database)
 */
export async function getApprovalByCallId(callId: string): Promise<Approval | null> {
  const db = getDb()
  const [row] = await db.select().from(approvals).where(eq(approvals.part_id, callId)).limit(1)
  return row ? rowToApproval(row) : null
}

/**
 * List approvals for a thread
 */
export async function listApprovals(threadId: string): Promise<Approval[]> {
  const db = getDb()
  const rows = await db
    .select()
    .from(approvals)
    .where(eq(approvals.thread_id, threadId))
    .orderBy(desc(approvals.created_at))

  return rows.map(rowToApproval)
}

/**
 * List approvals by status
 */
export async function listApprovalsByStatus(status: ApprovalStatus): Promise<Approval[]> {
  const db = getDb()
  const rows = await db
    .select()
    .from(approvals)
    .where(eq(approvals.status, status))
    .orderBy(asc(approvals.created_at))

  return rows.map(rowToApproval)
}

/**
 * Update an approval
 */
export async function updateApproval(
  id: string,
  input: UpdateApprovalInput
): Promise<Approval | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    return await getApproval(id)
  }

  const [current] = await db.select().from(approvals).where(eq(approvals.id, id)).limit(1)
  if (!current) {
    return null
  }

  const updates: Partial<ApprovalRow> = {}

  if (input.status !== undefined) {
    updates.status = input.status
  }
  if (input.decidedBy !== undefined) {
    updates.decided_by = input.decidedBy
  }
  if (input.decidedAt !== undefined) {
    updates.decided_at = input.decidedAt.toISOString()
  }

  await db.update(approvals).set(updates).where(eq(approvals.id, id))

  const [updated] = await db.select().from(approvals).where(eq(approvals.id, id)).limit(1)
  if (!updated) {
    throw new Error('Failed to retrieve updated approval')
  }

  return rowToApproval(updated)
}

/**
 * Delete an approval
 */
export async function deleteApproval(id: string): Promise<boolean> {
  const db = getDb()

  const [current] = await db.select().from(approvals).where(eq(approvals.id, id)).limit(1)
  if (!current) {
    return false
  }

  await db.delete(approvals).where(eq(approvals.id, id))

  return true
}

/**
 * Get pending approvals (oldest first)
 */
export async function getPendingApprovals(limitCount?: number): Promise<Approval[]> {
  const db = getDb()

  const baseQuery = db
    .select()
    .from(approvals)
    .where(eq(approvals.status, 'pending'))
    .orderBy(asc(approvals.created_at))

  const rows = limitCount !== undefined ? await baseQuery.limit(limitCount) : await baseQuery

  return rows.map(rowToApproval)
}

/**
 * Get expired pending approvals
 */
export async function getExpiredApprovals(): Promise<Approval[]> {
  const db = getDb()
  const now = new Date()
  const nowIso = now.toISOString()

  // Query all pending approvals, then filter in JS for those that are expired
  const rows = await db.select().from(approvals).where(eq(approvals.status, 'pending'))

  const expired = rows.filter((row: ApprovalRow) => {
    if (!row.expires_at) return false
    return row.expires_at < nowIso
  })

  // Sort by expires_at ascending
  expired.sort((a: ApprovalRow, b: ApprovalRow) => {
    const aTime = a.expires_at ? new Date(a.expires_at).getTime() : 0
    const bTime = b.expires_at ? new Date(b.expires_at).getTime() : 0
    return aTime - bTime
  })

  return expired.map(rowToApproval)
}

/**
 * Mark expired approvals
 */
export async function markExpiredApprovals(): Promise<number> {
  const expired = await getExpiredApprovals()

  for (const approval of expired) {
    await updateApproval(approval.id, { status: 'expired' })
  }

  return expired.length
}
