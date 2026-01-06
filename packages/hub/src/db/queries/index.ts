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
} from '../../approval/queries'

// Message queries
export {
  createMessage,
  deleteMessage,
  deleteThreadMessages,
  getMessage,
  getMessageCount,
  listMessages,
  listMessagesPaginated,
} from './messages'

// Schedule queries
export {
  createSchedule,
  deleteSchedule,
  getSchedule,
  listSchedules,
  updateSchedule,
} from './schedules'

// Schedule run queries
export {
  createScheduleRun,
  getLatestRunForSchedule,
  getRunStatistics,
  getScheduleRun,
  listScheduleRunsForSchedule,
  updateScheduleRun,
} from './schedule-runs'

// Settings queries
export {
  getSetting,
  getToolDefaults,
  setSetting,
  setSettingsDatabase,
  setToolDefaults,
} from './settings'

// Task queries
export {
  backfillSortOrders,
  createTask,
  deleteTask,
  deriveQuadrant,
  getTask,
  getSortOrderBounds,
  getTodayView,
  listTasks,
  listTasksByManualOrder,
  reorderTask,
  setTasksDatabase,
  updateTask,
  type TaskFilters,
} from './tasks'

// Thread queries
export {
  createThread,
  deleteThread,
  getThread,
  getThreadsBySource,
  listThreads,
  updateThread,
  updateThreadStatus,
} from './threads'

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
} from './tool-calls'
