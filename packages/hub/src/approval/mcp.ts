/**
 * MCP-specific approval helpers
 *
 * Provides utilities for integrating approval flow with MCP tool execution.
 * MCP tools don't have thread context by default, so we need to:
 * 1. Track thread associations for workers
 * 2. Create synthetic ToolCall objects for approval system
 */

import type { ToolCall, ToolDefinition } from "@remy/core";
import { generateToolCallId } from "@remy/core/utils/id";

/**
 * Result of an MCP approval request
 */
export interface McpApprovalResult {
  status: "approved" | "denied" | "expired";
}

/**
 * Create a synthetic ToolCall for MCP approval flow
 *
 * MCP tool executions don't naturally have ToolCall objects, so we create
 * a synthetic one that's compatible with the existing approval system.
 *
 * @param workerId - Worker executing the tool
 * @param toolName - Name of the tool being executed
 * @param args - Tool arguments
 * @param threadId - Thread ID (required for approval tracking)
 * @returns Synthetic ToolCall for approval system
 */
export function createSyntheticToolCall(
  workerId: string,
  toolName: string,
  args: unknown,
  threadId: string,
): ToolCall {
  return {
    id: generateToolCallId(),
    threadId,
    tool: toolName,
    arguments: args,
    workerId,
    status: "pending",
    result: null,
    error: null,
    startedAt: null,
    completedAt: null,
    createdAt: new Date(),
  };
}

/**
 * Check if a tool has the destructiveHint annotation
 *
 * Helper for MCP servers to check if they should request approval
 *
 * @param tool - Tool definition to check
 * @returns true if tool needs approval
 */
export function toolNeedsApproval(tool: ToolDefinition): boolean {
  return tool.annotations?.destructiveHint === true;
}
