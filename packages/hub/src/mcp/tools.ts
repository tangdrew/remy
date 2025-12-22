/**
 * MCP Tool Listing - Dynamic tool registry from worker pool
 *
 * Handles:
 * - Querying online workers for available tools
 * - Formatting tools for MCP protocol (remy:workerId:toolName)
 * - Preserving tool annotations for approval decisions
 */

import type { Database } from "../db/client.js";
import type { ToolDefinition } from "@remy/core/types/tool";
import { getOnlineWorkers } from "../registry/workers.js";

/**
 * MCP Tool format (Model Context Protocol)
 */
export interface McpTool {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, unknown>;
    required?: string[];
    [key: string]: unknown;
  };
  annotations?: {
    destructiveHint?: boolean;
    readOnlyHint?: boolean;
    idempotentHint?: boolean;
    approvalTimeoutMs?: number;
  };
}

/**
 * Get all available tools from online workers
 *
 * Tools are formatted as `remy:workerId:toolName` to allow OpenCode
 * to route calls back to specific workers.
 *
 * @param db - Database instance
 * @returns Array of MCP-formatted tools
 */
export async function getAvailableTools(db: Database): Promise<McpTool[]> {
  const workers = await getOnlineWorkers(db);
  const tools: McpTool[] = [];

  for (const worker of workers) {
    if (!worker.tools || !Array.isArray(worker.tools)) {
      continue;
    }

    for (const tool of worker.tools as ToolDefinition[]) {
      tools.push({
        name: `remy:${worker.id}:${tool.name}`,
        description: tool.description,
        inputSchema: {
          type: "object",
          properties: tool.inputSchema.properties,
          required: tool.inputSchema.required,
          ...(tool.inputSchema as Record<string, unknown>),
        },
        // Preserve annotations for approval flow
        annotations: tool.annotations,
      });
    }
  }

  return tools;
}

/**
 * Parse a tool name in format `remy:workerId:toolName`
 *
 * @param fullName - Full tool name from MCP call
 * @returns Parsed components or null if invalid format
 */
export function parseToolName(fullName: string): {
  prefix: string;
  workerId: string;
  toolName: string;
} | null {
  const parts = fullName.split(":");
  if (parts.length !== 3) {
    return null;
  }

  const [prefix, workerId, toolName] = parts;
  if (prefix !== "remy" || !workerId || !toolName) {
    return null;
  }

  return { prefix, workerId, toolName };
}
