/**
 * Database queries for threads
 *
 * Uses Drizzle ORM for database operations.
 * Data changes are automatically replicated via Postgres logical replication (Zero Sync).
 */

import type {
	CreateThreadInput,
	Thread,
	ThreadStatus,
	ToolConfig,
	UpdateThreadInput,
} from "@remy/core";
import { generateThreadId } from "@remy/core";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";

/**
 * Database row type for threads (snake_case)
 * Drizzle stores dates as ISO strings in text/timestamp columns
 */
interface ThreadRow {
	id: string;
	title: string | null;
	status: string;
	source_type: string;
	source_id: string | null;
	is_title_generated: boolean | null;
	tool_config: unknown; // JSON (jsonb in Postgres, JSON string in SQLite)
	created_at: string;
	updated_at: string;
}

/**
 * Convert database row to Thread type
 */
function rowToThread(row: ThreadRow): Thread {
	return {
		id: row.id,
		title: row.title,
		status: row.status as ThreadStatus,
		sourceType: row.source_type as Thread["sourceType"],
		sourceId: row.source_id,
		isTitleGenerated: row.is_title_generated ?? false,
		toolConfig: row.tool_config ? (row.tool_config as ToolConfig) : null,
		createdAt: new Date(row.created_at),
		updatedAt: new Date(row.updated_at),
	};
}

/**
 * Create a new thread
 */
export async function createThread(input: CreateThreadInput): Promise<Thread> {
	const db = getDb();
	const id = input.id || generateThreadId();
	const now = new Date().toISOString();

	const threadData = {
		id,
		title: input.title ?? null,
		status: "active" as const,
		source_type: input.sourceType,
		source_id: input.sourceId ?? null,
		is_title_generated: false,
		tool_config: null,
		created_at: now,
		updated_at: now,
	};

	// Insert thread
	const result = await db.transaction(async (tx) => {
		await tx.insert(threads).values(threadData);
		return threadData;
	});

	return rowToThread(result);
}

/**
 * Get a thread by ID
 */
export async function getThread(id: string): Promise<Thread | null> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(threads)
		.where(eq(threads.id, id))
		.limit(1);
	return row ? rowToThread(row) : null;
}

/**
 * List all threads with optional status filter
 */
export async function listThreads(status?: ThreadStatus): Promise<Thread[]> {
	const db = getDb();

	const rows = status
		? await db.select().from(threads).where(eq(threads.status, status))
		: await db.select().from(threads);

	return rows.map(rowToThread);
}

/**
 * Update a thread
 */
export async function updateThread(
	id: string,
	input: UpdateThreadInput,
): Promise<Thread | null> {
	const db = getDb();

	if (Object.keys(input).length === 0) {
		// No updates, just return the existing thread
		return await getThread(id);
	}

	const now = new Date().toISOString();

	// Update thread
	const result = await db.transaction(async (tx) => {
		// Build update object
		const updates: Partial<ThreadRow> = {
			updated_at: now,
		};
		if (input.title !== undefined) updates.title = input.title;
		if (input.status !== undefined) updates.status = input.status;
		if (input.isTitleGenerated !== undefined)
			updates.is_title_generated = input.isTitleGenerated;
		if (input.toolConfig !== undefined) {
			updates.tool_config = input.toolConfig || null;
		}

		// Update thread
		await tx.update(threads).set(updates).where(eq(threads.id, id));

		// Get updated thread
		const [updated] = await tx
			.select()
			.from(threads)
			.where(eq(threads.id, id))
			.limit(1);
		if (!updated) {
			throw new Error("Failed to retrieve updated thread");
		}

		return updated;
	});

	return result ? rowToThread(result) : null;
}

/**
 * Delete a thread (also deletes messages and tool calls via CASCADE)
 */
export async function deleteThread(id: string): Promise<boolean> {
	const db = getDb();

	// Delete thread (CASCADE will delete related records)
	const result = await db.transaction(async (tx) => {
		const [current] = await tx
			.select()
			.from(threads)
			.where(eq(threads.id, id))
			.limit(1);
		if (!current) {
			return false;
		}

		await tx.delete(threads).where(eq(threads.id, id));
		return true;
	});

	return result;
}

/**
 * Get threads by source
 */
export async function getThreadsBySource(
	sourceType: Thread["sourceType"],
	sourceId: string,
): Promise<Thread[]> {
	const db = getDb();

	const rows = await db
		.select()
		.from(threads)
		.where(
			and(eq(threads.source_type, sourceType), eq(threads.source_id, sourceId)),
		);

	return rows.map(rowToThread);
}

/**
 * Update thread status only
 * Convenience function for status transitions (active -> completed/cancelled/error)
 */
export async function updateThreadStatus(
	id: string,
	status: ThreadStatus,
): Promise<Thread | null> {
	return updateThread(id, { status });
}

/**
 * Get Claude Code SDK session ID for a thread
 * Used for resuming conversations with the Claude Code SDK
 */
export async function getClaudeSessionId(
	threadId: string,
): Promise<string | null> {
	const db = getDb();
	const [row] = await db
		.select({ claude_session_id: threads.claude_session_id })
		.from(threads)
		.where(eq(threads.id, threadId))
		.limit(1);
	return row?.claude_session_id ?? null;
}

/**
 * Update Claude Code SDK session ID for a thread
 * Called after receiving session_init event from the SDK
 */
export async function updateClaudeSessionId(
	threadId: string,
	sessionId: string,
): Promise<void> {
	const db = getDb();
	await db
		.update(threads)
		.set({
			claude_session_id: sessionId,
			updated_at: new Date().toISOString(),
		})
		.where(eq(threads.id, threadId));
}
