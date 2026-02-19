/**
 * Database queries for message parts
 *
 * Uses Drizzle ORM for database operations.
 * Data changes are automatically replicated via Postgres logical replication (Zero Sync).
 */

import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db/instance";
import type { MessagePart } from "@/db/schema";
import { messageParts } from "@/db/schema";

/**
 * Part types
 */
export type PartType = "text" | "tool_call" | "tool_result" | "reasoning";

/**
 * Part status
 */
export type PartStatus = "pending" | "streaming" | "completed" | "error";

/**
 * Input for creating a new part
 */
export interface CreatePartInput {
	id?: string;
	messageId: string;
	partIndex: number;
	type: PartType;
	status?: PartStatus;
	content?: string;
	toolCallId?: string;
	toolName?: string;
	toolArguments?: unknown;
	toolResult?: unknown;
	toolError?: unknown;
	workerId?: string;
	startedAt?: Date;
	completedAt?: Date;
}

/**
 * Input for updating a part
 */
export interface UpdatePartInput {
	status?: PartStatus;
	content?: string;
	toolResult?: unknown;
	toolError?: unknown;
	workerId?: string;
	startedAt?: Date;
	completedAt?: Date;
}

/**
 * Database row type (snake_case)
 */
interface MessagePartRow {
	id: string;
	message_id: string;
	part_index: number;
	type: string;
	status: string;
	content: string | null;
	tool_call_id: string | null;
	tool_name: string | null;
	tool_arguments: unknown;
	tool_result: unknown;
	tool_error: unknown;
	worker_id: string | null;
	started_at: string | null;
	completed_at: string | null;
	created_at: string;
}

/**
 * Helper to convert database row to MessagePart type
 */
function rowToMessagePart(row: MessagePartRow): MessagePart {
	return {
		id: row.id,
		message_id: row.message_id,
		part_index: row.part_index,
		type: row.type,
		status: row.status,
		content: row.content,
		tool_call_id: row.tool_call_id,
		tool_name: row.tool_name,
		tool_arguments: row.tool_arguments,
		tool_result: row.tool_result,
		tool_error: row.tool_error,
		worker_id: row.worker_id,
		started_at: row.started_at,
		completed_at: row.completed_at,
		created_at: row.created_at,
	};
}

/**
 * Create a new part
 *
 * Uses ON CONFLICT DO NOTHING to handle race condition where Zero's
 * optimistic update may have already synced this record.
 */
export async function createPart(input: CreatePartInput): Promise<MessagePart> {
	const db = getDb();
	const id =
		input.id || `part_${input.messageId}_${input.partIndex}_${Date.now()}`;
	const now = new Date().toISOString();

	const partData = {
		id,
		message_id: input.messageId,
		part_index: input.partIndex,
		type: input.type,
		status: input.status || "completed",
		content: input.content || null,
		tool_call_id: input.toolCallId || null,
		tool_name: input.toolName || null,
		tool_arguments: input.toolArguments || null,
		tool_result: input.toolResult || null,
		tool_error: input.toolError || null,
		worker_id: input.workerId || null,
		started_at: input.startedAt ? input.startedAt.toISOString() : null,
		completed_at: input.completedAt ? input.completedAt.toISOString() : null,
		created_at: now,
	};

	const [inserted] = await db
		.insert(messageParts)
		.values(partData)
		.onConflictDoNothing()
		.returning();

	if (!inserted) {
		throw new Error(
			`Part insert conflict: message=${input.messageId} index=${input.partIndex} id=${id}`,
		);
	}

	return rowToMessagePart(inserted);
}

/**
 * Update part content/status
 */
export async function updatePart(
	id: string,
	input: UpdatePartInput,
): Promise<MessagePart> {
	const db = getDb();

	if (Object.keys(input).length === 0) {
		const [row] = await db
			.select()
			.from(messageParts)
			.where(eq(messageParts.id, id))
			.limit(1);
		if (!row) {
			throw new Error(`Part not found: ${id}`);
		}
		return rowToMessagePart(row);
	}

	const result = await db.transaction(async (tx) => {
		const updates: Partial<MessagePartRow> = {};

		if (input.status !== undefined) {
			updates.status = input.status;
		}
		if (input.content !== undefined) {
			updates.content = input.content;
		}
		if (input.toolResult !== undefined) {
			updates.tool_result = input.toolResult;
		}
		if (input.toolError !== undefined) {
			updates.tool_error = input.toolError;
		}
		if (input.workerId !== undefined) {
			updates.worker_id = input.workerId;
		}
		if (input.startedAt !== undefined) {
			updates.started_at = input.startedAt.toISOString();
		}
		if (input.completedAt !== undefined) {
			updates.completed_at = input.completedAt.toISOString();
		}

		await tx.update(messageParts).set(updates).where(eq(messageParts.id, id));

		const [updated] = await tx
			.select()
			.from(messageParts)
			.where(eq(messageParts.id, id))
			.limit(1);
		if (!updated) {
			throw new Error("Failed to retrieve updated part");
		}

		return updated;
	});

	return rowToMessagePart(result);
}

/**
 * Get parts for a message
 */
export async function getMessageParts(
	messageId: string,
): Promise<MessagePart[]> {
	const db = getDb();
	const rows = await db
		.select()
		.from(messageParts)
		.where(eq(messageParts.message_id, messageId))
		.orderBy(asc(messageParts.part_index));

	return rows.map(rowToMessagePart);
}

/**
 * Get pending tool calls (for worker polling)
 */
export async function getPendingToolCalls(
	limit?: number,
): Promise<MessagePart[]> {
	const db = getDb();

	const baseQuery = db
		.select()
		.from(messageParts)
		.where(
			and(
				eq(messageParts.type, "tool_call"),
				eq(messageParts.status, "pending"),
				// Only return parts pre-assigned to a worker via executeOnWorker.
				// Harness-managed tool calls (e.g. read_plan, update_plan) have no worker_id
				// and should not be picked up by workers.
				isNotNull(messageParts.worker_id),
			),
		)
		.orderBy(asc(messageParts.created_at));

	const rows = limit ? await baseQuery.limit(limit) : await baseQuery;

	return rows.map(rowToMessagePart);
}

/**
 * Claim tool call for worker
 */
export async function claimToolCall(
	partId: string,
	workerId: string,
): Promise<MessagePart | null> {
	const db = getDb();

	// Check if part exists and is pending
	const [existing] = await db
		.select()
		.from(messageParts)
		.where(eq(messageParts.id, partId))
		.limit(1);

	if (
		!existing ||
		existing.status !== "pending" ||
		existing.type !== "tool_call"
	) {
		return null;
	}

	return updatePart(partId, {
		workerId,
		status: "streaming",
		startedAt: new Date(),
	});
}

/**
 * Complete tool call with success
 */
export async function completeToolCall(
	partId: string,
	result: unknown,
): Promise<MessagePart> {
	return updatePart(partId, {
		status: "completed",
		toolResult: result,
		completedAt: new Date(),
	});
}

/**
 * Fail tool call with error
 */
export async function failToolCall(
	partId: string,
	error: unknown,
): Promise<MessagePart> {
	return updatePart(partId, {
		status: "error",
		toolError: error,
		completedAt: new Date(),
	});
}

/**
 * Get tool result by tool_call_id
 */
export async function getToolResult(
	toolCallId: string,
): Promise<MessagePart | null> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(messageParts)
		.where(
			and(
				eq(messageParts.type, "tool_result"),
				eq(messageParts.tool_call_id, toolCallId),
			),
		)
		.limit(1);

	return row ? rowToMessagePart(row) : null;
}

/**
 * Get next part index for a message
 */
export async function getNextPartIndex(messageId: string): Promise<number> {
	const db = getDb();

	const [result] = await db
		.select({
			maxIndex: sql<number>`COALESCE(MAX(${messageParts.part_index}), -1)`,
		})
		.from(messageParts)
		.where(eq(messageParts.message_id, messageId));

	return (result?.maxIndex ?? -1) + 1;
}
