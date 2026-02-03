/**
 * Database queries for approvals
 *
 * Uses Drizzle ORM for database operations.
 * Handles creating, querying, and updating tool call approvals.
 */

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { approvals } from "@/db/schema";
import type { RememberScope } from "@/types/tool";

export interface CreateApprovalInput {
	id?: string;
	threadId: string;
	partId: string;
	tool: string;
	arguments: unknown;
	summary?: string;
	requestedPaths?: string[];
	rememberScope?: RememberScope;
}

export interface UpdateApprovalInput {
	status?: string;
	decidedBy?: string;
	decidedAt?: string;
	rememberScope?: RememberScope;
}

/**
 * Create a new approval record
 */
export async function createApproval(input: CreateApprovalInput) {
	const db = getDb();
	const id = input.id || `approval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
	const now = new Date().toISOString();

	const data = {
		id,
		thread_id: input.threadId,
		part_id: input.partId,
		tool: input.tool,
		arguments: input.arguments,
		summary: input.summary || null,
		status: "pending",
		requested_paths: input.requestedPaths || null,
		remember_scope: input.rememberScope || null,
		created_at: now,
	};

	await db.insert(approvals).values(data);
	return data;
}

/**
 * Update an approval (approve/deny)
 */
export async function updateApproval(id: string, input: UpdateApprovalInput) {
	const db = getDb();

	const updates: Record<string, unknown> = {};
	if (input.status !== undefined) updates.status = input.status;
	if (input.decidedBy !== undefined) updates.decided_by = input.decidedBy;
	if (input.decidedAt !== undefined) updates.decided_at = input.decidedAt;
	if (input.rememberScope !== undefined) updates.remember_scope = input.rememberScope;

	await db.update(approvals).set(updates).where(eq(approvals.id, id));
}

/**
 * Get pending approval for a specific part
 */
export async function getPendingApprovalByPartId(partId: string) {
	const db = getDb();
	const [row] = await db
		.select()
		.from(approvals)
		.where(
			and(
				eq(approvals.part_id, partId),
				eq(approvals.status, "pending"),
			),
		)
		.limit(1);
	return row || null;
}

/**
 * Get all pending approvals for a thread
 */
export async function getPendingApprovalsByThread(threadId: string) {
	const db = getDb();
	return db
		.select()
		.from(approvals)
		.where(
			and(
				eq(approvals.thread_id, threadId),
				eq(approvals.status, "pending"),
			),
		);
}

/**
 * Check if a tool+path combination was previously approved for a thread
 * Looks for approved approvals with remember_scope = 'thread'
 */
export async function findThreadApproval(threadId: string, tool: string) {
	const db = getDb();
	const [row] = await db
		.select()
		.from(approvals)
		.where(
			and(
				eq(approvals.thread_id, threadId),
				eq(approvals.tool, tool),
				eq(approvals.status, "approved"),
				eq(approvals.remember_scope, "thread"),
			),
		)
		.limit(1);
	return row || null;
}
