/**
 * useToolProgress Hook
 *
 * Reactive hook for tracking tool execution progress.
 * Uses the tool_calls table to track status.
 */

import { queryDb } from "@livestore/livestore";
import { useStore } from "@livestore/react";
import { useMemo } from "react";

import { tables } from "../store/schema";

/**
 * ToolProgress type (camelCase for TypeScript)
 */
export interface ToolProgress {
	callId: string;
	tool: string;
	status: "pending" | "running" | "completed" | "failed";
	result: unknown | null;
	error: string | null;
}

/**
 * Transform database row to ToolProgress type
 */
function rowToToolProgress(row: typeof tables.tool_calls.Type): ToolProgress {
	return {
		callId: row.id,
		tool: row.tool,
		status: row.status as ToolProgress["status"],
		result: row.result ? JSON.parse(row.result) : null,
		error: row.error,
	};
}

/**
 * Hook to query tool progress for a thread
 *
 * @example
 * ```tsx
 * // Get all tool calls for a thread
 * const progress = useToolProgress('thread-123')
 * ```
 */
export function useToolProgress(threadId: string): ToolProgress[] {
	const { store } = useStore();

	const queryDef = useMemo(() => {
		const tableQuery = tables.tool_calls.where({ thread_id: threadId });
		return queryDb(tableQuery, { label: `useToolProgress:${threadId}` });
	}, [threadId]);

	const rows = store.useQuery(queryDef);
	return useMemo(() => rows.map(rowToToolProgress), [rows]);
}

/**
 * Hook to get progress for a single tool call
 *
 * @example
 * ```tsx
 * const progress = useToolCallProgress('call-123')
 * // progress is ToolProgress | null
 * ```
 */
export function useToolCallProgress(callId: string): ToolProgress | null {
	const { store } = useStore();

	const queryDef = useMemo(() => {
		const tableQuery = tables.tool_calls.where({ id: callId });
		return queryDb(tableQuery, { label: `useToolCallProgress:${callId}` });
	}, [callId]);

	const rows = store.useQuery(queryDef);
	return rows[0] ? rowToToolProgress(rows[0]) : null;
}
