/**
 * Database queries for approvals
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 */

import type { Approval, ApprovalStatus, CreateApprovalInput, UpdateApprovalInput } from '@remy/core'
import { generateApprovalId } from '@remy/core'
import { stateSchema } from '@remy/core/state/schema'
import { asc, desc, eq } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client'
import { approvals, outbox } from '../db/drizzle-schema'

/**
 * Database row type (snake_case)
 */
interface ApprovalRow {
  id: string
  thread_id: string
  call_id: string
  tool: string
  arguments: string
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
    callId: row.call_id,
    tool: row.tool,
    arguments: row.arguments,
    summary: row.summary,
    status: row.status as ApprovalStatus,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Global database instance for backward compatibility
 */
let _globalDb: HubDatabase | null = null

/**
 * Set the database instance
 */
export function setApprovalsDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Approvals database not initialized. Call setApprovalsDatabase() first.')
  }
  return _globalDb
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
    call_id: input.callId,
    tool: input.tool,
    arguments: JSON.stringify(input.arguments),
    summary: input.summary || null,
    status: 'pending' as const,
    decided_by: null,
    decided_at: null,
    expires_at: input.expiresAt ? input.expiresAt.toISOString() : null,
    created_at: now,
  }

  const result = db.transaction((tx) => {
    tx.insert(approvals).values(approvalData).run()

    const event = stateSchema.approvals.insert({
      value: approvalData,
    })

    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return approvalData
  })

  return rowToApproval(result)
}

/**
 * Get an approval by ID
 */
export function getApproval(id: string): Approval | null {
  const db = getDb()
  const row = db.select().from(approvals).where(eq(approvals.id, id)).get()
  return row ? rowToApproval(row) : null
}

/**
 * Get approval by call ID
 */
export function getApprovalByCallId(callId: string): Approval | null {
  const db = getDb()
  const row = db.select().from(approvals).where(eq(approvals.call_id, callId)).get()
  return row ? rowToApproval(row) : null
}

/**
 * List approvals for a thread
 */
export function listApprovals(threadId: string): Approval[] {
  const db = getDb()
  const rows = db
    .select()
    .from(approvals)
    .where(eq(approvals.thread_id, threadId))
    .orderBy(desc(approvals.created_at))
    .all()

  return rows.map(rowToApproval)
}

/**
 * List approvals by status
 */
export function listApprovalsByStatus(status: ApprovalStatus): Approval[] {
  const db = getDb()
  const rows = db
    .select()
    .from(approvals)
    .where(eq(approvals.status, status))
    .orderBy(asc(approvals.created_at))
    .all()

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
    return getApproval(id)
  }

  const result = db.transaction((tx) => {
    const current = tx.select().from(approvals).where(eq(approvals.id, id)).get()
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

    tx.update(approvals).set(updates).where(eq(approvals.id, id)).run()

    const updated = tx.select().from(approvals).where(eq(approvals.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated approval')
    }

    const event = stateSchema.approvals.update({
      value: updated,
      oldValue: current,
    })

    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return updated
  })

  return result ? rowToApproval(result) : null
}

/**
 * Delete an approval
 */
export async function deleteApproval(id: string): Promise<boolean> {
  const db = getDb()

  const result = db.transaction((tx) => {
    const current = tx.select().from(approvals).where(eq(approvals.id, id)).get()
    if (!current) {
      return false
    }

    tx.delete(approvals).where(eq(approvals.id, id)).run()

    const event = stateSchema.approvals.delete({
      oldValue: current,
    })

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
 * Get pending approvals (oldest first)
 */
export function getPendingApprovals(limitCount?: number): Approval[] {
  const db = getDb()

  const baseQuery = db
    .select()
    .from(approvals)
    .where(eq(approvals.status, 'pending'))
    .orderBy(asc(approvals.created_at))

  const rows = limitCount !== undefined ? baseQuery.limit(limitCount).all() : baseQuery.all()

  return rows.map(rowToApproval)
}

/**
 * Get expired pending approvals
 */
export function getExpiredApprovals(): Approval[] {
  const db = getDb()
  const now = new Date()
  const nowIso = now.toISOString()

  // Query all pending approvals, then filter in JS for those that are expired
  const rows = db.select().from(approvals).where(eq(approvals.status, 'pending')).all()

  const expired = rows.filter((row) => {
    if (!row.expires_at) return false
    return row.expires_at < nowIso
  })

  // Sort by expires_at ascending
  expired.sort((a, b) => {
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
  const expired = getExpiredApprovals()

  for (const approval of expired) {
    await updateApproval(approval.id, { status: 'expired' })
  }

  return expired.length
}
