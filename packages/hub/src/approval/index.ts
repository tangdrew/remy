/**
 * Approval module - manages approval flow for destructive tool operations
 *
 * Exports:
 * - ApprovalManager - main approval flow manager
 * - Resolver functions - tool access level resolution
 * - Query functions - database operations for approvals
 * - MCP helpers - utilities for integrating approval with MCP tools
 */

export { ApprovalManager } from './manager'
export {
  doesToolNeedApproval,
  isToolDisabled,
  resolveToolAccess,
  type ToolAccessResolution,
} from './resolver'
export {
  createSyntheticToolCall,
  type McpApprovalResult,
  toolNeedsApproval,
} from './mcp'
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
