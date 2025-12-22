/**
 * Database queries index
 *
 * Exports all query functions for threads, messages, and tool calls
 */

// Approval queries (from approval module)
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
} from "../../approval/queries";

// Message queries
export {
  createMessage,
  deleteMessage,
  deleteThreadMessages,
  getMessage,
  getMessageCount,
  listMessages,
  listMessagesPaginated,
} from "./messages";
// Session mapping queries
export {
  getSessionForThread,
  getThreadForSession,
  linkSessionToThread,
  listSessionMappings,
  unlinkSession,
} from "./sessions";
export type { SessionMapping } from "./sessions";
// Thread queries
export {
  createThread,
  deleteThread,
  getThread,
  getThreadsBySource,
  listThreads,
  updateThread,
  updateThreadStatus,
} from "./threads";
// Tool call queries
export {
  cancelThreadToolCalls,
  claimToolCall,
  completeToolCall,
  createToolCall,
  deleteToolCall,
  failToolCall,
  getPendingToolCalls,
  getToolCall,
  listToolCalls,
  listToolCallsByStatus,
  listToolCallsByWorker,
  updateToolCall,
} from "./tool-calls";
