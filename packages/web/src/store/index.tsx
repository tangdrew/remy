/**
 * Store for threads and messages
 *
 * Uses TanStack DB via @durable-streams/state for reactive state management.
 * The StreamDB connects to the hub's Durable Streams server and syncs state
 * automatically using the State Protocol.
 */

import type { Message, Thread } from "@remy/core";
import type { MessageState, ThreadState, TaskState } from "@remy/core/state/schema";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { getDB, preloadDB } from "./db";

// ============================================================================
// Database initialization
// ============================================================================

/**
 * Initialize the StreamDB connection
 * Call this early in the app lifecycle to start syncing
 */
export async function initializeStore(): Promise<void> {
	await preloadDB();
}

// ============================================================================
// Type conversion helpers
// ============================================================================

/**
 * Convert ThreadState (snake_case, string dates) to Thread (camelCase, Date objects)
 *
 * The StreamDB stores values from the State Protocol, which should have snake_case fields.
 * However, we check for both formats defensively.
 */
function threadStateToThread(state: ThreadState): Thread {
	// Handle case where data might not have expected structure
	if (!state || typeof state !== "object") {
		console.error("[Store] Invalid thread state:", state);
		throw new Error("Invalid thread state");
	}

	// Cast to any to access properties flexibly
	const raw = state as Record<string, unknown>;

	// Get ID - should always be present
	const id = (state.id || raw.id || "unknown") as string;

	// Get title - can be null
	const title = (state.title ?? raw.title ?? null) as string | null;

	// Get status
	const status = (state.status || raw.status || "active") as Thread["status"];

	// Get sourceType - try both snake_case and camelCase
	const sourceType = (state.source_type ||
		raw.sourceType ||
		raw.source_type ||
		"user") as Thread["sourceType"];

	// Get sourceId - try both snake_case and camelCase
	const sourceId = (state.source_id ?? raw.sourceId ?? raw.source_id ?? null) as
		| string
		| null;

	// Get dates - try snake_case first, then camelCase
	const createdAtRaw = state.created_at ?? raw.createdAt ?? raw.created_at;
	const updatedAtRaw = state.updated_at ?? raw.updatedAt ?? raw.updated_at;

	// Parse dates, defaulting to now if not available
	let createdAt: Date;
	let updatedAt: Date;

	if (createdAtRaw) {
		createdAt = new Date(createdAtRaw as string);
		if (isNaN(createdAt.getTime())) {
			console.warn("[Store] Invalid created_at date:", createdAtRaw);
			createdAt = new Date();
		}
	} else {
		console.warn("[Store] Missing created_at for thread:", id);
		createdAt = new Date();
	}

	if (updatedAtRaw) {
		updatedAt = new Date(updatedAtRaw as string);
		if (isNaN(updatedAt.getTime())) {
			console.warn("[Store] Invalid updated_at date:", updatedAtRaw);
			updatedAt = new Date();
		}
	} else {
		updatedAt = new Date();
	}

	return {
		id,
		title,
		status,
		sourceType,
		sourceId,
		createdAt,
		updatedAt,
	};
}

/**
 * Convert MessageState (snake_case, string dates) to Message (camelCase, Date objects)
 */
function messageStateToMessage(state: MessageState): Message {
	return {
		id: state.id,
		threadId: state.thread_id,
		role: state.role as Message["role"],
		content: state.content,
		createdAt: new Date(state.created_at),
	};
}

// ============================================================================
// Threads Store - Cached snapshot pattern
// ============================================================================

// Cache for threads snapshot
let threadsSnapshot: Thread[] = [];
let threadsVersion = 0;

function getThreadsSnapshot(): Thread[] {
	return threadsSnapshot;
}

function updateThreadsSnapshot() {
	const db = getDB();
	const collection = db.collections.threads;
	const items: Thread[] = [];

	console.log(
		"[Store] updateThreadsSnapshot - collection size:",
		collection.size,
	);

	for (const [key, value] of collection.entries()) {
		// Log the raw value to see exact structure
		console.log("[Store] Raw thread - key:", key);
		console.log("[Store] Raw thread - typeof value:", typeof value);
		console.log(
			"[Store] Raw thread - value keys:",
			value ? Object.keys(value) : "null",
		);
		console.log(
			"[Store] Raw thread - full value:",
			JSON.stringify(value, null, 2),
		);

		try {
			const converted = threadStateToThread(value as unknown as ThreadState);
			items.push(converted);
		} catch (err) {
			console.error("[Store] Error converting thread:", err, value);
		}
	}

	threadsSnapshot = items;
	threadsVersion++;
	console.log(
		"[Store] Updated threads snapshot:",
		items.length,
		"threads, version:",
		threadsVersion,
	);
}

// ============================================================================
// Messages Store - Cached snapshot pattern
// ============================================================================

// Cache for messages snapshot
let messagesSnapshot: Message[] = [];
let messagesVersion = 0;

function getMessagesSnapshot(): Message[] {
	return messagesSnapshot;
}

function updateMessagesSnapshot() {
	const db = getDB();
	const collection = db.collections.messages;
	const items: Message[] = [];

	for (const [, value] of collection.entries()) {
		try {
			items.push(messageStateToMessage(value as unknown as MessageState));
		} catch (err) {
			console.error("[Store] Error converting message:", err, value);
		}
	}

	messagesSnapshot = items;
	messagesVersion++;
	console.log(
		"[Store] Updated messages snapshot:",
		items.length,
		"messages, version:",
		messagesVersion,
	);
}

// ============================================================================
// Initialize subscriptions
// ============================================================================

let subscriptionsInitialized = false;

function initializeSubscriptions() {
	if (subscriptionsInitialized) return;
	subscriptionsInitialized = true;

	const db = getDB();

	// Subscribe to threads changes
	db.collections.threads.subscribeChanges(
		() => {
			console.log("[Store] Threads collection changed");
			updateThreadsSnapshot();
		},
		{ includeInitialState: true },
	);

	// Subscribe to messages changes
	db.collections.messages.subscribeChanges(
		() => {
			console.log("[Store] Messages collection changed");
			updateMessagesSnapshot();
		},
		{ includeInitialState: true },
	);

	console.log("[Store] Subscriptions initialized");
}

// ============================================================================
// Threads - Using StreamDB
// ============================================================================

/**
 * Hook to get all threads with automatic reactivity
 */
export function useThreads(): Thread[] {
	// Initialize subscriptions on first use
	useEffect(() => {
		initializeSubscriptions();
		preloadDB();
	}, []);

	const [, forceUpdate] = useState(0);
	const versionRef = useRef(threadsVersion);

	// Re-render when version changes
	useEffect(() => {
		const db = getDB();
		const subscription = db.collections.threads.subscribeChanges(() => {
			if (threadsVersion !== versionRef.current) {
				versionRef.current = threadsVersion;
				forceUpdate((v) => v + 1);
			}
		});
		return () => subscription.unsubscribe();
	}, []);

	return threadsSnapshot;
}

/**
 * Hook to get a single thread by ID
 */
export function useThread(threadId: string): Thread | undefined {
	const threads = useThreads();

	return useMemo(() => {
		return threads.find((t) => t.id === threadId);
	}, [threads, threadId]);
}

// ============================================================================
// Messages - Using StreamDB
// ============================================================================

/**
 * Hook to get messages for a specific thread
 */
export function useThreadMessages(threadId: string) {
	const [isLoading, setIsLoading] = useState(true);
	const [updateCounter, forceUpdate] = useState(0);
	const versionRef = useRef(messagesVersion);

	// Initialize subscriptions on first use
	useEffect(() => {
		initializeSubscriptions();
		preloadDB().then(() => setIsLoading(false));
	}, []);

	// Re-render when version changes
	useEffect(() => {
		const db = getDB();
		const subscription = db.collections.messages.subscribeChanges(() => {
			if (messagesVersion !== versionRef.current) {
				versionRef.current = messagesVersion;
				forceUpdate((v) => v + 1);
			}
		});
		return () => subscription.unsubscribe();
	}, []);

	// Filter messages for this thread
	// Note: We depend on updateCounter to re-run when messagesSnapshot changes
	const messages = useMemo(() => {
		if (!threadId) return [];
		return messagesSnapshot.filter((msg) => msg.threadId === threadId);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [threadId, updateCounter]);

	// Refetch is a no-op since we're using real-time sync
	const refetch = useCallback(() => {
		console.log(
			"[Store] refetch() called - data is already synced via Durable Streams",
		);
	}, []);

	// addMessage is handled via hub commands
	const addMessage = useCallback((_message: Message) => {
		console.log("[Store] addMessage() - messages should be added via hub API");
	}, []);

	return { messages, isLoading, refetch, addMessage };
}

// ============================================================================
// Tasks - Using StreamDB
// ============================================================================

// Cache for tasks snapshot
let tasksSnapshot: TaskState[] = [];
let tasksVersion = 0;

function getTasksSnapshot(): TaskState[] {
	return tasksSnapshot;
}

function updateTasksSnapshot() {
	const db = getDB();
	const collection = db.collections.tasks;
	const items: TaskState[] = [];

	for (const [, value] of collection.entries()) {
		try {
			items.push(value as unknown as TaskState);
		} catch (err) {
			console.error("[Store] Error converting task:", err, value);
		}
	}

	tasksSnapshot = items;
	tasksVersion++;
	console.log(
		"[Store] Updated tasks snapshot:",
		items.length,
		"tasks, version:",
		tasksVersion,
	);
}

/**
 * Hook to get all tasks with automatic reactivity
 */
export function useTasks(): TaskState[] {
	// Initialize subscriptions on first use
	useEffect(() => {
		initializeSubscriptions();
		preloadDB();
	}, []);

	const [, forceUpdate] = useState(0);
	const versionRef = useRef(tasksVersion);

	// Subscribe to tasks collection changes
	useEffect(() => {
		const db = getDB();

		// Initialize tasks subscription if not already done
		const subscription = db.collections.tasks.subscribeChanges(
			() => {
				console.log("[Store] Tasks collection changed");
				updateTasksSnapshot();
				if (tasksVersion !== versionRef.current) {
					versionRef.current = tasksVersion;
					forceUpdate((v) => v + 1);
				}
			},
			{ includeInitialState: true },
		);

		return () => subscription.unsubscribe();
	}, []);

	return tasksSnapshot;
}

/**
 * Hook to get a single task by ID
 */
export function useTask(taskId: string): TaskState | undefined {
	const tasks = useTasks();

	return useMemo(() => {
		return tasks.find((t) => t.id === taskId);
	}, [tasks, taskId]);
}

// ============================================================================
// Legacy exports (for backward compatibility)
// ============================================================================

/**
 * Insert a thread (legacy - now handled via hub)
 * @deprecated Use hub API to create threads
 */
export function insertThread(_thread: Thread) {
	console.warn(
		"[Store] insertThread() is deprecated - threads are synced via Durable Streams",
	);
}

/**
 * Update a thread (legacy - now handled via hub)
 * @deprecated Use hub API to update threads
 */
export function updateThread(_threadId: string, _updates: Partial<Thread>) {
	console.warn(
		"[Store] updateThread() is deprecated - threads are synced via Durable Streams",
	);
}

/**
 * Delete a thread (legacy - now handled via hub)
 * @deprecated Use hub API to delete threads
 */
export function deleteThread(_threadId: string) {
	console.warn(
		"[Store] deleteThread() is deprecated - threads are synced via Durable Streams",
	);
}

/**
 * Insert a message (legacy - now handled via hub)
 * @deprecated Use hub API to send messages
 */
export function insertMessage(_message: Message) {
	console.warn(
		"[Store] insertMessage() is deprecated - messages are synced via Durable Streams",
	);
}

/**
 * Add a message to the local state (for optimistic updates)
 * @deprecated Optimistic updates are handled by TanStack DB transactions
 */
export function addMessageToState(
	_setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
	_message: Message,
) {
	console.warn("[Store] addMessageToState() is deprecated");
}
