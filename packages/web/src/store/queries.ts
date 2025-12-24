/**
 * Query Helpers for LiveStore
 *
 * Common query patterns and utilities for reactive data access.
 */

import { queryDb } from "@livestore/livestore";
import { tables } from "./schema";

/**
 * Query all threads ordered by most recent first
 */
export const queryAllThreads = () =>
	queryDb(tables.threads.orderBy("updated_at", "desc"), {
		label: "queryAllThreads",
	});

/**
 * Query threads by status
 */
export const queryThreadsByStatus = (status: string) =>
	queryDb(tables.threads.where({ status }).orderBy("updated_at", "desc"), {
		label: `queryThreadsByStatus:${status}`,
	});

/**
 * Query a single thread by ID
 */
export const queryThreadById = (id: string) =>
	queryDb(tables.threads.where({ id }), {
		label: `queryThreadById:${id}`,
	});

/**
 * Query messages for a thread
 */
export const queryMessagesByThread = (threadId: string) =>
	queryDb(
		tables.messages.where({ thread_id: threadId }).orderBy("created_at", "asc"),
		{
			label: `queryMessagesByThread:${threadId}`,
		},
	);

/**
 * Query all workers
 */
export const queryAllWorkers = () =>
	queryDb(tables.workers, {
		label: "queryAllWorkers",
	});

/**
 * Query workers by status
 */
export const queryWorkersByStatus = (status: string) =>
	queryDb(tables.workers.where({ status }), {
		label: `queryWorkersByStatus:${status}`,
	});

/**
 * Query tool calls by thread ID
 */
export const queryToolCallsByThread = (threadId: string) =>
	queryDb(tables.tool_calls.where({ thread_id: threadId }), {
		label: `queryToolCallsByThread:${threadId}`,
	});

/**
 * Query a single tool call by ID
 */
export const queryToolCallById = (callId: string) =>
	queryDb(tables.tool_calls.where({ id: callId }), {
		label: `queryToolCallById:${callId}`,
	});

/**
 * Query pending approvals for a thread
 */
export const queryPendingApprovals = (threadId: string) =>
	queryDb(tables.approvals.where({ thread_id: threadId, status: "pending" }), {
		label: `queryPendingApprovals:${threadId}`,
	});
