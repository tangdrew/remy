/**
 * Worker Tools - Type definitions and re-exports
 *
 * The actual tool building, routing, and execution logic has moved to
 * packages/app/src/pi/tool-runtime.ts (the central tool runtime service).
 *
 * This module retains:
 * - PiToolDefinition interface (used by core tools, extension tool, etc.)
 * - Re-exports of tool execution context functions
 */

// Re-export context functions for use by the agent
export {
	clearToolExecutionContext,
	setToolExecutionContext,
} from "@/mcp/executor";

/**
 * Pi tool definition matching the pi-agent-core AgentTool interface.
 *
 * Used by all tools (worker proxy, core, extension) as the common tool shape.
 */
export interface PiToolDefinition {
	name: string;
	label: string;
	description: string;
	parameters: any;
	execute: (
		toolCallId: string,
		params: Record<string, unknown>,
		signal?: AbortSignal,
		onUpdate?: (update: any) => void,
		ctx?: any,
	) => Promise<{ content: Array<{ type: string; text: string }>; isError?: boolean }>;
}
