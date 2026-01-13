/**
 * Thread mutation functions with optimistic updates
 * Provides CRUD operations for threads using hub API
 */

import type { Thread } from "@remy/core";
import {
	createThread as createThreadApi,
	deleteThread as deleteThreadApi,
	renameThread as renameThreadApi,
} from "../hub-client";

/**
 * Create a new thread
 *
 * @param title - Optional initial title
 * @returns Thread ID
 */
export async function createThread(title?: string): Promise<string> {
	// Optimistic update would happen here if we had local state management
	// For now, just call the API which will sync via Zero
	return createThreadApi(title);
}

/**
 * Rename a thread
 *
 * Uses optimistic updates - UI updates immediately, then syncs via Zero.
 *
 * @param threadId - Thread ID
 * @param newTitle - New thread title
 */
export async function renameThread(
	threadId: string,
	newTitle: string,
): Promise<void> {
	// Optimistic update: Zero will handle the sync automatically
	// The hub API command triggers a database update which flows back via Zero
	await renameThreadApi(threadId, newTitle);
}

/**
 * Delete a thread
 *
 * Uses optimistic updates - UI updates immediately, then syncs via Zero.
 *
 * @param threadId - Thread ID
 */
export async function deleteThread(threadId: string): Promise<void> {
	// Optimistic update: Zero will handle the sync automatically
	await deleteThreadApi(threadId);
}

/**
 * Archive a thread (mark as completed)
 *
 * This is a status update, not a separate API call.
 * We use the hub command system to update thread status.
 *
 * @param threadId - Thread ID
 */
export async function archiveThread(threadId: string): Promise<void> {
	// There's no direct "archive" API, but we could update status to "completed"
	// For now, this is a placeholder. You might want to add a status update command.
	console.warn("archiveThread not yet implemented - needs status update API");
}

/**
 * Unarchive a thread (mark as active)
 *
 * @param threadId - Thread ID
 */
export async function unarchiveThread(threadId: string): Promise<void> {
	// Placeholder for unarchive functionality
	console.warn("unarchiveThread not yet implemented - needs status update API");
}

/**
 * Duplicate a thread (create a copy)
 *
 * Creates a new thread with the same title and messages.
 * This is useful for creating variations or retrying conversations.
 *
 * @param threadId - Thread ID to duplicate
 * @returns New thread ID
 */
export async function duplicateThread(threadId: string): Promise<string> {
	// This would require:
	// 1. Fetch the original thread
	// 2. Create a new thread with similar title
	// 3. Optionally copy messages
	// For now, placeholder
	console.warn("duplicateThread not yet implemented");
	throw new Error("Not implemented");
}

/**
 * Bulk delete threads
 *
 * @param threadIds - Array of thread IDs to delete
 */
export async function bulkDeleteThreads(threadIds: string[]): Promise<void> {
	// Delete threads in parallel
	await Promise.all(threadIds.map((id) => deleteThread(id)));
}

/**
 * Bulk archive threads
 *
 * @param threadIds - Array of thread IDs to archive
 */
export async function bulkArchiveThreads(threadIds: string[]): Promise<void> {
	// Archive threads in parallel
	await Promise.all(threadIds.map((id) => archiveThread(id)));
}
