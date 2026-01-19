/**
 * Tool Renderer Types
 *
 * Defines interfaces for custom tool call and result renderers.
 * Allows specialized UI for specific tools beyond the default JSON display.
 */

/**
 * Props for rendering a tool call
 */
export interface ToolCallRendererProps {
	/** The tool name (e.g., "mcp_bash", "mcp_read") */
	toolName: string;
	/** Tool arguments (any valid JSON value) */
	args: unknown;
	/** Tool execution status */
	status?: string | null;
	/** Tool call ID for tracking */
	toolCallId?: string | null;
}

/**
 * Props for rendering a tool result
 */
export interface ToolResultRendererProps {
	/** The tool name (e.g., "mcp_bash", "mcp_read") */
	toolName: string;
	/** Tool result data (any valid JSON value) */
	result: unknown;
	/** Error data if tool failed */
	error: unknown;
	/** Tool call ID for tracking */
	toolCallId?: string | null;
	/** Tool arguments (for context in result rendering) */
	args?: unknown;
}

/**
 * Tool call renderer function
 * Return null to fall back to default renderer
 */
export type ToolCallRenderer = (
	props: ToolCallRendererProps,
) => React.ReactNode | null;

/**
 * Tool result renderer function
 * Return null to fall back to default renderer
 */
export type ToolResultRenderer = (
	props: ToolResultRendererProps,
) => React.ReactNode | null;

/**
 * Registry entry for a tool renderer
 */
export interface ToolRendererEntry {
	/** Custom renderer for tool calls */
	toolCall?: ToolCallRenderer;
	/** Custom renderer for tool results */
	toolResult?: ToolResultRenderer;
}
