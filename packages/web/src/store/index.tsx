/**
 * TanStack DB store for threads and messages
 * Provides reactive collections with SSR support
 */

import type { Message, Thread } from "@remy/core";
import { createCollection, useLiveQuery } from "@tanstack/react-db";
import { fetchMessages, fetchThreads } from "../lib/hub-client";

/**
 * Threads collection
 * Syncs with the hub API
 */
export const threadsCollection = createCollection<Thread>({
	id: "threads",
	getKey: (thread) => thread.id,
	sync: {
		sync({ begin, write, commit, markReady }) {
			begin();
			fetchThreads().then((threads) => {
				for (const thread of threads) {
					write({ value: thread, type: "insert" });
				}
				commit();
				markReady();
			});
		},
	},
});

/**
 * Messages collection
 * Syncs with the hub API per thread
 */
export const messagesCollection = createCollection<Message>({
	id: "messages",
	getKey: (message) => message.id,
	sync: {
		sync({ begin, commit, markReady }) {
			// Messages are loaded per-thread, not on initial sync
			// Actual loading happens via loadThreadMessages
			begin();
			commit();
			markReady();
		},
	},
});

/**
 * Load messages for a specific thread
 */
export async function loadThreadMessages(threadId: string): Promise<void> {
	const messages = await fetchMessages(threadId);
	for (const message of messages) {
		messagesCollection.insert(message);
	}
}

/**
 * Hook to get all threads
 */
export function useThreads() {
	const { data } = useLiveQuery(() => threadsCollection);
	return data ?? [];
}

/**
 * Hook to get a single thread by ID
 */
export function useThread(threadId: string) {
	const threads = useThreads();
	return threads.find((t) => t.id === threadId);
}

/**
 * Hook to get messages for a specific thread
 */
export function useThreadMessages(threadId: string) {
	const { data } = useLiveQuery(() => messagesCollection, [threadId]);
	return data?.filter((m) => m.threadId === threadId) ?? [];
}

/**
 * Hook to get a single message by ID
 */
export function useMessage(messageId: string) {
	const { data } = useLiveQuery(() => messagesCollection);
	return data?.find((m) => m.id === messageId);
}
