/**
 * Thread data hook - Zero Sync integration
 * Uses Zero queries for real-time reactive data access
 *
 * Note: This hook maintains the original API for compatibility, but has limitations:
 * - `messages` returns empty array (use getThreadMessages(threadId) instead)
 * - preview and messageCount are not computed (Zero schema doesn't store these)
 * - Mutations are placeholders (thread mutators not yet implemented)
 *
 * For new code, prefer using Zero queries directly:
 * - useQuery(queries.threads.all()) for threads
 * - useQuery(queries.messages.byThread({ threadId })) for messages
 */

import { useCallback, useMemo } from "react";
import { useQuery, queries } from "../store/zero";
import type { Message, Thread } from "../types/thread";

interface UseThreadsReturn {
	threads: Thread[];
	messages: Message[];
	createThread: (title: string, firstMessage: string) => Thread;
	archiveThread: (threadId: string) => void;
	deleteThread: (threadId: string) => void;
	getThreadMessages: (threadId: string) => Message[];
	addMessage: (
		threadId: string,
		role: Message["role"],
		content: string,
		toolCalls?: Message["toolCalls"],
	) => Message;
}

/**
 * Convert Zero thread row (snake_case) to app Thread type (camelCase)
 * Note: App Thread type includes preview and messageCount which aren't in Zero schema
 */
function convertThread(row: any): Thread {
	return {
		id: row.id,
		title: row.title ?? "Untitled",
		status: row.status ?? "active",
		// Preview and messageCount not available from Zero schema
		// These would need to be computed by querying messages or added to schema
		preview: "",
		messageCount: 0,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
		updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
	};
}

/**
 * Convert Zero message row (snake_case) to app Message type (camelCase)
 * Note: Currently unused as messages array returns empty - use getThreadMessages() instead
 */
// function convertMessage(row: any): Message {
// 	return {
// 		id: row.id,
// 		threadId: row.thread_id,
// 		role: row.role as Message["role"],
// 		content: row.content,
// 		timestamp: row.created_at ? new Date(row.created_at) : new Date(),
// 		// Note: toolCalls not in Zero schema yet
// 		toolCalls: undefined,
// 	};
// }

export function useThreads(): UseThreadsReturn {
	// Note: zero instance not currently used as mutations are not implemented
	// const zero = useZero();
	const [threadRows] = useQuery(queries.threads.all());

	// Convert Zero rows to app Thread types
	const threads = useMemo(() => {
		return threadRows.map(convertThread);
	}, [threadRows]);

	// Note: The original hook returned ALL messages across ALL threads
	// Zero doesn't have a messages.all() query, only messages.byThread()
	// Returning empty array for compatibility - use getThreadMessages() instead
	const messages = useMemo(() => [] as Message[], []);

	const createThread = useCallback(
		(title: string, firstMessage: string): Thread => {
			// TODO: Implement thread.create mutator in zero-mutators.ts
			// For now, return a placeholder
			console.warn(
				"[useThreads.createThread] Thread mutators not yet implemented in zero-mutators.ts",
				{ title, firstMessage },
			);

			const now = new Date();
			const newThread: Thread = {
				id: `thread-${Date.now()}`,
				title,
				preview: firstMessage.slice(0, 100),
				createdAt: now,
				updatedAt: now,
				status: "active",
				messageCount: 1,
			};

			return newThread;
		},
		[],
	);

	const archiveThread = useCallback(
		(_threadId: string) => {
			// TODO: Implement thread.update mutator in zero-mutators.ts
			// Should update status to "archived"
			console.warn(
				"[useThreads.archiveThread] Thread mutators not yet implemented in zero-mutators.ts",
				{ threadId: _threadId },
			);
		},
		[],
	);

	const deleteThread = useCallback(
		(_threadId: string) => {
			// TODO: Implement thread.delete mutator in zero-mutators.ts
			console.warn(
				"[useThreads.deleteThread] Thread mutators not yet implemented in zero-mutators.ts",
				{ threadId: _threadId },
			);
		},
		[],
	);

	const getThreadMessages = useCallback(
		(_threadId: string): Message[] => {
			// Note: This is not reactive and requires Zero's internal cache
			// For reactive message lists, components should use:
			//   const [rows] = useQuery(queries.messages.byThread({ threadId }))
			//
			// This function is provided for API compatibility but cannot query synchronously
			console.warn(
				`[useThreads.getThreadMessages] Cannot synchronously query messages for thread ${_threadId}. Use useQuery(queries.messages.byThread({ threadId })) in components for reactive access.`,
			);
			return [];
		},
		[],
	);

	const addMessage = useCallback(
		(
			threadId: string,
			role: Message["role"],
			content: string,
			toolCalls?: Message["toolCalls"],
		): Message => {
			// TODO: Use messages.send mutator or create a new one
			// messages.send creates both user and assistant messages
			// May need a different mutator for just adding a single message
			console.warn(
				"[useThreads.addMessage] Message mutators exist but may need adjustment for single message adds",
			);

			const now = new Date();
			const newMessage: Message = {
				id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
				threadId,
				role,
				content,
				timestamp: now,
				toolCalls,
			};

			return newMessage;
		},
		[],
	);

	return {
		threads,
		messages,
		createThread,
		archiveThread,
		deleteThread,
		getThreadMessages,
		addMessage,
	};
}
