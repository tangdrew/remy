/**
 * Approval entity - represents a pending approval for a tool call
 */

import type { RememberScope } from './tool'

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired'

export interface Approval {
  id: string
  threadId: string
  callId: string
  tool: string
  arguments: unknown
  summary: string | null
  status: ApprovalStatus
  decidedBy: string | null
  decidedAt: Date | null
  expiresAt: Date | null
  requestedPaths: string[] | null
  rememberScope: RememberScope | null
  createdAt: Date
}

export interface CreateApprovalInput {
  id?: string
  threadId: string
  callId: string
  tool: string
  arguments: unknown
  summary?: string
  expiresAt?: Date
  requestedPaths?: string[]
  rememberScope?: RememberScope
}

export interface UpdateApprovalInput {
  status?: ApprovalStatus
  decidedBy?: string
  decidedAt?: Date
  rememberScope?: RememberScope
}

export interface ApprovalDecision {
  approvalId: string
  decision: 'approved' | 'denied'
  decidedBy?: string
  rememberScope?: RememberScope
}
