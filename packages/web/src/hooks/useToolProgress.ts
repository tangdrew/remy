/**
 * useToolProgress Hook
 *
 * Reactive hook for tracking tool execution progress.
 * Uses the tool_calls table to track status.
 */

import { useToolCalls } from "../store";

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
 * Hook to query tool progress for a thread
 *
 * @example
 * ```tsx
 * // Get all tool calls for a thread
 * const progress = useToolProgress('thread-123')
 * ```
 */
export function useToolProgress(threadId: string): ToolProgress[] {
	const toolCalls = useToolCalls(threadId);

	return toolCalls.map((call) => ({
		callId: call.id,
		tool: call.tool,
		status: call.status as ToolProgress["status"],
		result: call.result ? JSON.parse(call.result) : null,
		error: call.error,
	}));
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
export function useToolCallProgress(_callId: string): ToolProgress | null {
	// We need to get all tool calls and filter for the specific one
	// This is not ideal but works for now - in a real app we'd want a dedicated hook
	// For now, we'll return null and let components use useToolCalls directly
	// TODO: Implement when needed
	return null;
}
