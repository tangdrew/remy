/**
 * useThreads hook
 * Manages thread state with filtering, sorting, and derived data
 * Provides a simple interface for thread list components
 */

import type { Thread } from "@remy/core";
import { useMemo, useState } from "react";
import { useThreadMessages, useThreads as useThreadsStore } from "../../store";

export type ThreadFilter = "active" | "archived";
export type ThreadSort = "recent" | "alphabetical";

export interface UseThreadsResult {
	threads: Thread[];
	filter: ThreadFilter;
	setFilter: (filter: ThreadFilter) => void;
	sort: ThreadSort;
	setSort: (sort: ThreadSort) => void;
	isLoading: boolean;
	messageCountByThread: Record<string, number>;
	previewByThread: Record<string, string>;
}

/**
 * Hook to manage thread list state with filtering and sorting
 *
 * Deep module pattern: Simple interface (filter, sort) hides complex logic
 * (filtering, sorting, message counting, preview extraction)
 */
export function useThreads(): UseThreadsResult {
	const allThreads = useThreadsStore();
	const [filter, setFilter] = useState<ThreadFilter>("active");
	const [sort, setSort] = useState<ThreadSort>("recent");

	// Filter threads based on status
	const filteredThreads = useMemo(() => {
		return allThreads.filter((thread) => {
			if (filter === "active") {
				return thread.status === "active";
			}
			// archived = any non-active status
			return thread.status !== "active";
		});
	}, [allThreads, filter]);

	// Sort threads
	const sortedThreads = useMemo(() => {
		const sorted = [...filteredThreads];

		if (sort === "recent") {
			sorted.sort((a, b) => {
				const aTime = a.updatedAt.getTime();
				const bTime = b.updatedAt.getTime();
				return bTime - aTime; // Most recent first
			});
		} else if (sort === "alphabetical") {
			sorted.sort((a, b) => {
				const aTitle = (a.title || "Untitled").toLowerCase();
				const bTitle = (b.title || "Untitled").toLowerCase();
				return aTitle.localeCompare(bTitle);
			});
		}

		return sorted;
	}, [filteredThreads, sort]);

	// Derive message counts and previews
	// Note: This is a placeholder. In a real implementation, we'd need to
	// query messages for each thread, which could be expensive.
	// Consider caching or moving this to Zero queries.
	const messageCountByThread = useMemo(() => {
		const counts: Record<string, number> = {};
		// For now, return empty counts
		// In production, you'd query messages per thread
		return counts;
	}, []);

	const previewByThread = useMemo(() => {
		const previews: Record<string, string> = {};
		// For now, return empty previews
		// In production, you'd get the first user message content
		return previews;
	}, []);

	return {
		threads: sortedThreads,
		filter,
		setFilter,
		sort,
		setSort,
		isLoading: false, // Zero queries are always "loaded"
		messageCountByThread,
		previewByThread,
	};
}

/**
 * Hook to get thread-specific data (messages, preview, etc.)
 */
export function useThreadData(threadId: string) {
	const { messages } = useThreadMessages(threadId);

	const messageCount = messages.length;

	const preview = useMemo(() => {
		// Get first user message as preview
		const firstUserMessage = messages.find((m) => m.role === "user");
		if (!firstUserMessage) return undefined;

		// Truncate to ~100 chars
		const content = firstUserMessage.content;
		if (content.length > 100) {
			return content.substring(0, 100) + "...";
		}
		return content;
	}, [messages]);

	return {
		messageCount,
		preview,
		messages,
	};
}
