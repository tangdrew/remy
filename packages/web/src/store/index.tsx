/**
 * Store for threads and messages
 * Uses TanStack DB for threads, React state for messages (simpler reactivity)
 */

import type { Message, Thread } from "@remy/core";
import { createCollection, useLiveQuery } from "@tanstack/react-db";
import { useCallback, useEffect, useState } from "react";
import { fetchMessages, fetchThreads } from "../lib/hub-client";

/**
 * Threads collection
 * Syncs with the hub API
 */
export const threadsCollection = createCollection<Thread>({
	id: "threads",
	getKey: (thread) => thread.id,
	// Allow direct inserts from SSE events
	onInsert: async () => {},
	onUpdate: async () => {},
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
 * Fetches messages from hub API and maintains local state
 */
export function useThreadMessages(threadId: string) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [isLoading, setIsLoading] = useState(false);

	const loadMessages = useCallback(async () => {
		if (!threadId) return;

		setIsLoading(true);
		try {
			const fetchedMessages = await fetchMessages(threadId);
			setMessages(fetchedMessages);
		} catch (error) {
			console.error("[Store] Error loading messages:", error);
		} finally {
			setIsLoading(false);
		}
	}, [threadId]);

	useEffect(() => {
		loadMessages();
	}, [loadMessages]);

	return { messages, isLoading, refetch: loadMessages };
}

/**
 * Add a message to the local state (for optimistic updates)
 * This is a helper that components can use
 */
export function addMessageToState(
	setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
	message: Message,
) {
	setMessages((prev) => [...prev, message]);
}
