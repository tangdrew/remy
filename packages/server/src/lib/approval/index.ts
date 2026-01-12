/**
 * Approval module - client-side approval flow for React server
 *
 * Exports:
 * - Manager functions for submitting decisions and formatting
 * - React components for displaying approval cards
 */

export {
  formatTimeRemaining,
  getApprovalTimeRemaining,
  isApprovalExpired,
  submitApprovalDecision,
} from './manager'
