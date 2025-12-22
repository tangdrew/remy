/**
 * Approval module - manages approval flow for destructive tool operations
 *
 * Exports:
 * - ApprovalManager - main approval flow manager
 * - Query functions - database operations for approvals
 * - MCP helpers - utilities for integrating approval with MCP tools
 */

export { ApprovalManager } from "./manager";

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
} from "./queries";

export {
  createSyntheticToolCall,
  toolNeedsApproval,
  type McpApprovalResult,
} from "./mcp";
