/**
 * Chat library - Hooks and mutations for chat functionality
 * Export all chat-related logic from a single entry point
 */

export { useThreads } from "./use-threads";
export { useMessages } from "./use-messages";
export {
	createThread,
	updateThread,
	deleteThread,
	archiveThread,
	unarchiveThread,
} from "./thread-mutations";
export {
	createMessage,
	updateMessageStatus,
	setMessageError,
	deleteMessage,
} from "./message-mutations";

// Re-export types
export type { Message } from "./use-messages";
export type { ThreadFilter, ThreadSort } from "./use-threads";
