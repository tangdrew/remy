/**
 * useMessages Hook
 *
 * Re-exports from the new store implementation with camelCase transformation
 * for backward compatibility.
 */

import type { MessageState } from "@remy/core/state/schema";
import { useMessages as useMessagesRaw } from "../store";

/**
 * Message type (camelCase for TypeScript)
 */
export interface Message {
	id: string;
	threadId: string;
	role: "user" | "assistant" | "system";
	content: string;
	createdAt: Date;
}

/**
 * Transform database row to Message type
 */
function messageStateToMessage(row: MessageState): Message {
	return {
		id: row.id,
		threadId: row.thread_id,
		role: row.role as Message["role"],
		content: row.content,
		createdAt: new Date(row.created_at),
	};
}

/**
 * Hook to query messages for a thread
 */
export function useMessages(threadId: string): Message[] {
	const messages = useMessagesRaw(threadId);
	return messages.map(messageStateToMessage);
}
