/**
 * Database queries for approvals
 */

import type { Approval, ApprovalStatus, CreateApprovalInput, UpdateApprovalInput } from '@remy/core'
import { generateApprovalId } from '@remy/core'
import { commitWithSync, events, getStore, tables } from '../db/client'

/**
 * Create a new approval
 */
export async function createApproval(input: CreateApprovalInput): Promise<Approval> {
  const store = await getStore()
  const id = input.id || generateApprovalId()
  const now = new Date().toISOString()

  await commitWithSync(
    store,
    events.approvalCreated({
      id,
      thread_id: input.threadId,
      call_id: input.callId,
      tool: input.tool,
      arguments: JSON.stringify(input.arguments),
      summary: input.summary || undefined,
      status: 'pending',
      decided_by: undefined,
      decided_at: undefined,
      expires_at: input.expiresAt ? input.expiresAt.toISOString() : undefined,
      created_at: now,
    })
  )

  // Query back the created approval
  const result = await store.query(tables.approvals.where({ id }).first())

  if (!result) {
    throw new Error('Failed to create approval')
  }

  return {
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }
}

/**
 * Get an approval by ID
 */
export async function getApproval(id: string): Promise<Approval | null> {
  const store = await getStore()
  const result = await store.query(tables.approvals.where({ id }).first())

  if (!result) {
    return null
  }

  return {
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }
}

/**
 * Get approval by call ID
 */
export async function getApprovalByCallId(callId: string): Promise<Approval | null> {
  const store = await getStore()
  const result = await store.query(tables.approvals.where({ call_id: callId }).first())

  if (!result) {
    return null
  }

  return {
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }
}

/**
 * List approvals for a thread
 */
export async function listApprovals(threadId: string): Promise<Approval[]> {
  const store = await getStore()
  const results = await store.query(
    tables.approvals.where({ thread_id: threadId }).orderBy('created_at', 'desc')
  )

  return results.map((result) => ({
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }))
}

/**
 * List approvals by status
 */
export async function listApprovalsByStatus(status: ApprovalStatus): Promise<Approval[]> {
  const store = await getStore()
  const results = await store.query(tables.approvals.where({ status }).orderBy('created_at', 'asc'))

  return results.map((result) => ({
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }))
}

/**
 * Update an approval
 */
export async function updateApproval(
  id: string,
  input: UpdateApprovalInput
): Promise<Approval | null> {
  const store = await getStore()

  // Build the update event payload
  const updates: {
    id: string
    status?: string
    decided_by?: string
    decided_at?: string
  } = { id }

  if (input.status !== undefined) {
    updates.status = input.status
  }

  if (input.decidedBy !== undefined) {
    updates.decided_by = input.decidedBy
  }

  if (input.decidedAt !== undefined) {
    updates.decided_at = input.decidedAt.toISOString()
  }

  // If no updates provided, just return the existing approval
  if (Object.keys(updates).length === 1) {
    return getApproval(id)
  }

  await commitWithSync(store, events.approvalUpdated(updates))

  // Query back the updated approval
  return getApproval(id)
}

/**
 * Delete an approval
 */
export async function deleteApproval(id: string): Promise<boolean> {
  const store = await getStore()

  // Check if approval exists first
  const existing = await store.query(tables.approvals.where({ id }).first())
  if (!existing) {
    return false
  }

  await commitWithSync(store, events.approvalDeleted({ id }))

  return true
}

/**
 * Get pending approvals (oldest first)
 */
export async function getPendingApprovals(limit?: number): Promise<Approval[]> {
  const store = await getStore()

  const results =
    limit !== undefined
      ? await store.query(
          tables.approvals.where({ status: 'pending' }).orderBy('created_at', 'asc').limit(limit)
        )
      : await store.query(
          tables.approvals.where({ status: 'pending' }).orderBy('created_at', 'asc')
        )

  return results.map((result) => ({
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }))
}

/**
 * Get expired pending approvals
 */
export async function getExpiredApprovals(): Promise<Approval[]> {
  const store = await getStore()
  const now = new Date()

  // Query all pending approvals, then filter in JS for those that are expired
  const results = await store.query(tables.approvals.where({ status: 'pending' }))

  const expired = results.filter((result) => {
    if (!result.expires_at) return false
    return new Date(result.expires_at) < now
  })

  // Sort by expires_at ascending
  expired.sort((a, b) => {
    const aTime = a.expires_at ? new Date(a.expires_at).getTime() : 0
    const bTime = b.expires_at ? new Date(b.expires_at).getTime() : 0
    return aTime - bTime
  })

  return expired.map((result) => ({
    id: result.id,
    threadId: result.thread_id,
    callId: result.call_id,
    tool: result.tool,
    arguments: result.arguments,
    summary: result.summary,
    status: result.status as ApprovalStatus,
    decidedBy: result.decided_by,
    decidedAt: result.decided_at ? new Date(result.decided_at) : null,
    expiresAt: result.expires_at ? new Date(result.expires_at) : null,
    createdAt: new Date(result.created_at),
  }))
}

/**
 * Mark expired approvals
 */
export async function markExpiredApprovals(): Promise<number> {
  const store = await getStore()

  // Get all expired approvals
  const expired = await getExpiredApprovals()

  // Update each one to expired status
  for (const approval of expired) {
    await commitWithSync(
      store,
      events.approvalUpdated({
        id: approval.id,
        status: 'expired',
      })
    )
  }

  return expired.length
}
