/**
 * useToolProgress Hook
 *
 * Reactive hook for tracking tool execution progress.
 * This is ephemeral data that doesn't persist across sessions.
 */

import { queryDb } from "@livestore/livestore";
import { useQuery } from "@livestore/react";
import { useMemo } from "react";
import { tables } from "../store/schema";

/**
 * Database row type (snake_case from SQLite)
 */
interface ToolProgressRow {
	readonly call_id: string;
	readonly progress: string; // Stored as string in SQLite
	readonly message: string | null;
}

/**
 * ToolProgress type (camelCase for TypeScript)
 */
export interface ToolProgress {
	callId: string;
	progress: number;
	message: string | null;
}

/**
 * Transform database row to ToolProgress type
 */
function rowToToolProgress(row: ToolProgressRow): ToolProgress {
	return {
		callId: row.call_id,
		progress: Number.parseFloat(row.progress) || 0, // Parse string to number
		message: row.message,
	};
}

/**
 * Hook to query tool progress
 *
 * @example
 * ```tsx
 * // Get all tool progress
 * const allProgress = useToolProgress()
 *
 * // Get specific tool call progress
 * const progress = useToolProgress('call-123')
 * ```
 */
export function useToolProgress(callId?: string): ToolProgress[] {
	const queryDef = useMemo(() => {
		const tableQuery = callId
			? tables.tool_progress.where({ call_id: callId })
			: tables.tool_progress;
		return queryDb(tableQuery, { label: `useToolProgress:${callId || "all"}` });
	}, [callId]);

	const rows = useQuery(queryDef) as ToolProgressRow[];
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
	const progress = useToolProgress(callId);
	return progress[0] ?? null;
}
