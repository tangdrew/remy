/**
 * Client-side ApprovalManager for React server
 *
 * This is a simplified client-side version that works with Zero sync.
 * The hub's ApprovalManager handles the server-side logic.
 *
 * This manager handles:
 * 1. Submitting approval decisions via mutators
 * 2. Providing React hooks for approval state
 * 3. Client-side validation before submission
 */

import type { Approval, ApprovalDecision } from '@remy/core'

/**
 * Submit an approval decision
 *
 * This is called when the user approves or denies a tool call.
 * The decision is submitted via Zero mutators, which sync to the hub.
 *
 * @param approvalId - ID of the approval to resolve
 * @param decision - 'approved' or 'denied'
 * @param decidedBy - Optional user ID (defaults to 'default-user')
 * @returns Promise that resolves when decision is submitted
 */
export async function submitApprovalDecision(
  approvalId: string,
  decision: 'approved' | 'denied',
  decidedBy = 'default-user'
): Promise<void> {
  // The actual implementation will use Zero mutators
  // For now, we'll use fetch to call the hub's API endpoint
  const response = await fetch('/api/approvals/resolve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      approvalId,
      decision,
      decidedBy,
    } satisfies ApprovalDecision),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to submit approval decision: ${error}`)
  }
}

/**
 * Check if an approval has expired
 */
export function isApprovalExpired(approval: Approval): boolean {
  if (!approval.expiresAt) return false
  return new Date() > approval.expiresAt
}

/**
 * Get time remaining for approval in milliseconds
 */
export function getApprovalTimeRemaining(approval: Approval): number | null {
  if (!approval.expiresAt) return null
  const remaining = approval.expiresAt.getTime() - Date.now()
  return Math.max(0, remaining)
}

/**
 * Format time remaining as human-readable string
 */
export function formatTimeRemaining(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`
  }
  return `${seconds}s`
}
