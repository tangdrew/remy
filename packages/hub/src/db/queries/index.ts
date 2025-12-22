/**
 * Database queries index
 *
 * Exports all query functions for threads, messages, and tool calls
 */

// Thread queries
export {
  createThread,
  getThread,
  listThreads,
  updateThread,
  deleteThread,
  getThreadsBySource,
} from './threads'

// Message queries
export {
  createMessage,
  getMessage,
  listMessages,
  listMessagesPaginated,
  deleteMessage,
  deleteThreadMessages,
  getMessageCount,
} from './messages'

// Tool call queries
export {
  createToolCall,
  getToolCall,
  listToolCalls,
  listToolCallsByStatus,
  listToolCallsByWorker,
  updateToolCall,
  deleteToolCall,
  getPendingToolCalls,
  claimToolCall,
  completeToolCall,
  failToolCall,
} from './tool-calls'

// Approval queries (from approval module)
export {
  createApproval,
  getApproval,
  getApprovalByCallId,
  listApprovals,
  listApprovalsByStatus,
  updateApproval,
  deleteApproval,
  getPendingApprovals,
  getExpiredApprovals,
  markExpiredApprovals,
} from '../../approval/queries'
