/**
 * Approval entity - represents a pending approval for a tool call
 */

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired"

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
}

export interface UpdateApprovalInput {
  status?: ApprovalStatus
  decidedBy?: string
  decidedAt?: Date
}

export interface ApprovalDecision {
  approvalId: string
  decision: "approved" | "denied"
  decidedBy?: string
}
