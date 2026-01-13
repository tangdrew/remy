/**
 * useMessages - Hook for fetching and managing messages in a thread
 * Provides real-time message updates via Zero Sync
 */

import { queries, useQuery } from "../../store/zero";

/**
 * Message type from Zero database (snake_case)
 */
export interface Message {
	id: string;
	thread_id: string;
	role: string;
	content: string;
	status: string | null;
	error: string | null;
	created_at: number | null;
}

/**
 * useMessages - Get messages for a thread with real-time updates
 *
 * @param threadId - Thread ID to fetch messages for
 * @returns Object with messages array and loading state
 */
export function useMessages(threadId: string) {
	const [messages] = useQuery(queries.messages.byThread({ threadId }));

	return {
		messages: messages || [],
		isLoading: messages === undefined,
	};
}
