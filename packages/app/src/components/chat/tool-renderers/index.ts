/**
 * Tool Renderer Registry
 *
 * Central registry for custom tool renderers.
 * Maps tool names to specialized rendering components.
 *
 * Usage:
 * 1. Import getToolCallRenderer/getToolResultRenderer in MessagePart
 * 2. Call with tool name to get custom renderer (or null for default)
 * 3. Add new renderers to TOOL_RENDERERS map below
 */

import { BashOutputRenderer } from "./BashOutputRenderer";
import {
	DefaultToolCallRenderer,
	DefaultToolResultRenderer,
} from "./DefaultToolRenderer";
import { DiffToolCallRenderer, DiffToolResultRenderer } from "./DiffRenderer";
import { FileReadResultRenderer } from "./FileReadRenderer";
import { GrepResultRenderer } from "./GrepResultRenderer";
import type { ToolRendererEntry } from "./types";

/**
 * Registry of custom tool renderers
 *
 * Add entries here to provide specialized rendering for specific tools.
 * Example:
 *   "mcp_bash": {
 *     toolCall: BashToolCallRenderer,
 *     toolResult: BashToolResultRenderer,
 *   }
 */
const TOOL_RENDERERS: Record<string, ToolRendererEntry> = {
	mcp_bash: {
		toolResult: BashOutputRenderer,
	},
	mcp_edit: {
		toolCall: DiffToolCallRenderer,
		toolResult: DiffToolResultRenderer,
	},
	mcp_grep: {
		toolResult: GrepResultRenderer,
	},
	mcp_read: {
		toolResult: FileReadResultRenderer,
	},
	mcp_write: {
		toolCall: DiffToolCallRenderer,
		toolResult: DiffToolResultRenderer,
	},
};

/**
 * Get a custom tool call renderer for a specific tool
 * Returns the default renderer if no custom renderer is registered
 */
export function getToolCallRenderer(toolName: string) {
	const entry = TOOL_RENDERERS[toolName];
	return entry?.toolCall || DefaultToolCallRenderer;
}

/**
 * Get a custom tool result renderer for a specific tool
 * Returns the default renderer if no custom renderer is registered
 */
export function getToolResultRenderer(toolName: string) {
	const entry = TOOL_RENDERERS[toolName];
	return entry?.toolResult || DefaultToolResultRenderer;
}

/**
 * Register a new tool renderer dynamically (for plugins/extensions)
 */
export function registerToolRenderer(
	toolName: string,
	renderer: ToolRendererEntry,
) {
	TOOL_RENDERERS[toolName] = renderer;
}

// Re-export types and default renderers for convenience
export type {
	ToolCallRenderer,
	ToolRendererEntry,
	ToolResultRenderer,
} from "./types";
export { DefaultToolCallRenderer, DefaultToolResultRenderer };

export type { ErrorInfo } from "./errors";
export { getErrorMessage } from "./errors";
// Re-export helper utilities
export { getToolIcon } from "./icons";
export { RetryButton } from "./RetryButton";
