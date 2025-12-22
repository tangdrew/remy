/**
 * Approval module - manages approval flow for destructive tool operations
 *
 * Exports:
 * - ApprovalManager - main approval flow manager
 * - Query functions - database operations for approvals
 */

export { ApprovalManager } from './manager'

export {
  createApproval,
  deleteApproval,
  getApproval,
  getApprovalByCallId,
  getExpiredApprovals,
  getPendingApprovals,
  listApprovals,
  listApprovalsByStatus,
  markExpiredApprovals,
  updateApproval,
} from './queries'
