/**
 * useMessages Hook
 *
 * Reactive hook for querying messages from LiveStore.
 */

import { queryDb } from "@livestore/livestore";
import { useStore } from "@livestore/react";
import { useMemo } from "react";

import { tables } from "../store/schema";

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
function rowToMessage(row: typeof tables.messages.Type): Message {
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
 *
 * @example
 * ```tsx
 * // Get all messages for a thread
 * const messages = useMessages('thread-123')
 * ```
 */
export function useMessages(threadId: string): Message[] {
	const { store } = useStore();

	// Create a memoized query definition
	const queryDef = useMemo(() => {
		return queryDb(
			tables.messages
				.where({ thread_id: threadId })
				.orderBy("created_at", "asc"),
			{ label: `useMessages:${threadId}` },
		);
	}, [threadId]);

	const rows = store.useQuery(queryDef);
	return useMemo(() => rows.map(rowToMessage), [rows]);
}
