/**
 * TanStack DB with Durable Streams integration
 *
 * Uses @durable-streams/state to create a StreamDB that syncs
 * state from the hub's Durable Streams server.
 *
 * The hub publishes state changes (threads, messages, etc.) to a Durable Stream,
 * and this StreamDB consumes those changes to maintain a reactive local cache.
 */

import { createStreamDB, type StreamDB } from "@durable-streams/state";
import { stateSchema } from "@remy/core/state/schema";
import { getStreamUrl } from "../lib/hub-client";

/**
 * Type for our StreamDB instance
 * Contains collections for threads, messages, toolCalls, approvals, workers, schedules
 */
export type RemyStreamDB = StreamDB<typeof stateSchema>;

// Singleton StreamDB instance (created lazily)
let _db: RemyStreamDB | null = null;
let _preloadPromise: Promise<void> | null = null;
let _status: "idle" | "loading" | "ready" | "error" = "idle";
let _error: Error | null = null;

// Subscribers for status changes
const listeners = new Set<() => void>();

/**
 * Get the StreamDB instance
 *
 * Creates the instance lazily on first access.
 * The DB is created synchronously but not connected until preload() is called.
 */
export function getDB(): RemyStreamDB {
	if (!_db) {
		_status = "loading";
		notifyListeners();

		const streamUrl = getStreamUrl();
		console.log("[StreamDB] Creating StreamDB with URL:", streamUrl);

		_db = createStreamDB({
			streamOptions: {
				url: streamUrl,
				contentType: "application/json",
				onError: async (error) => {
					// Check if this is a 410 Gone error (offset too old)
					if ("status" in error && error.status === 410) {
						console.warn(
							"[StreamDB] Offset stale (410), restarting from beginning",
						);
						// Restart from beginning by passing offset=-1 as a query param
						return { params: { offset: "-1" } };
					}
					throw error; // Let other errors propagate
				},
			},
			state: stateSchema,
		});
	}
	return _db;
}

/**
 * Preload the StreamDB
 *
 * Connects to the Durable Streams server and waits for initial data to sync.
 * This should be called early in the app lifecycle.
 *
 * @returns Promise that resolves when initial sync is complete
 */
export async function preloadDB(): Promise<void> {
	const db = getDB();

	// Only preload once
	if (!_preloadPromise) {
		console.log("[StreamDB] Starting preload...");
		_preloadPromise = db
			.preload()
			.then(() => {
				console.log("[StreamDB] Preload complete - data is ready");
				// Log current state of collections
				console.log(
					"[StreamDB] Threads collection size:",
					db.collections.threads.size,
				);
				console.log(
					"[StreamDB] Messages collection size:",
					db.collections.messages.size,
				);
				_status = "ready";
				notifyListeners();
			})
			.catch((err) => {
				console.error("[StreamDB] Preload failed:", err);
				_status = "error";
				_error = err;
				notifyListeners();
				throw err;
			});
	}

	return _preloadPromise;
}

/**
 * Close the StreamDB connection
 *
 * Call this when the app is unmounting to clean up resources.
 */
export function closeDB(): void {
	if (_db) {
		console.log("[StreamDB] Closing connection");
		_db.close();
		_db = null;
		_preloadPromise = null;
		_status = "idle";
		_error = null;
		notifyListeners();
	}
}

/**
 * Get the current stream loading status
 *
 * @returns Current status and error (if any)
 */
export function getStreamStatus() {
	return { status: _status, error: _error };
}

/**
 * Subscribe to stream status changes
 *
 * @param listener Callback to invoke when status changes
 * @returns Unsubscribe function
 */
export function subscribeToStatus(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/**
 * Notify all status listeners of a change
 */
function notifyListeners() {
	for (const fn of listeners) {
		fn();
	}
}

// Re-export the stateSchema for convenience
export { stateSchema };
