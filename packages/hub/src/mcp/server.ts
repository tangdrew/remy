/**
 * MCP Server - Exposes worker tools to OpenCode via Model Context Protocol
 *
 * Handles:
 * - tools/list: Dynamic tool listing from worker registry
 * - tools/call: Route calls to workers with approval flow
 * - Standalone-testable MCP server implementation
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Database } from "../db/client.js";
import type { StreamManager } from "../streams/index.js";
import type { ApprovalManager } from "../approval/manager.js";
import type { ToolDefinition } from "@remy/core/types/tool";
import type { Worker } from "@remy/core/types/worker";
import { getAvailableTools, parseToolName } from "./tools.js";
import { executeOnWorker } from "./executor.js";

/**
 * Configuration for Remy MCP Server
 */
export interface RemyMcpServerConfig {
  db: Database;
  streamManager: StreamManager;
  approvalManager: ApprovalManager;
}

/**
 * Create a Remy MCP Server
 *
 * The server exposes worker tools to OpenCode using the Model Context Protocol.
 * Tool names are formatted as `remy:workerId:toolName` to enable routing.
 *
 * @param config - Server configuration
 * @returns MCP Server instance
 */
export async function createRemyMcpServer(
  config: RemyMcpServerConfig,
): Promise<Server> {
  const server = new Server(
    {
      name: "remy-workers",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  /**
   * Handler: tools/list
   *
   * Returns all available tools from online workers.
   * Tools are dynamically queried from the worker registry.
   */
  server.setRequestHandler(ListToolsRequestSchema, async (_request) => {
    const tools = await getAvailableTools(config.db);

    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    };
  });

  /**
   * Handler: tools/call
   *
   * Routes tool calls to appropriate workers via StreamManager.
   * Handles approval flow for destructive operations.
   */
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    // Parse tool name: remy:workerId:toolName
    const parsed = parseToolName(name);
    if (!parsed) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code: "invalid_tool_name",
                message: `Invalid tool name format: ${name}. Expected remy:workerId:toolName`,
              },
            }),
          },
        ],
        isError: true,
      };
    }

    const { workerId, toolName } = parsed;

    // Get worker to find tool definition
    const worker = await getWorkerById(config.db, workerId);
    if (!worker) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code: "worker_not_found",
                message: `Worker ${workerId} not found or offline`,
              },
            }),
          },
        ],
        isError: true,
      };
    }

    // Find tool definition for approval check
    const toolDef = getToolFromWorker(worker, toolName);
    if (!toolDef) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code: "tool_not_found",
                message: `Tool ${toolName} not found on worker ${workerId}`,
              },
            }),
          },
        ],
        isError: true,
      };
    }

    // Check if approval is required
    if (toolDef.annotations?.destructiveHint) {
      // Note: In full implementation, we'd need thread context
      // For now, we create a minimal tool call object for approval
      const approvalDecision = await config.approvalManager.requestApproval(
        {
          id: `temp_${Date.now()}`,
          threadId: "mcp_thread", // TODO: Get from context
          tool: toolName,
          arguments: args,
          workerId,
          status: "pending",
          result: null,
          error: null,
          startedAt: null,
          completedAt: null,
          createdAt: new Date(),
        },
        toolDef,
      );

      if (approvalDecision.decision !== "approved") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: {
                  code: "approval_denied",
                  message: `Tool execution ${approvalDecision.decision}`,
                },
              }),
            },
          ],
          isError: true,
        };
      }
    }

    // Execute tool on worker
    try {
      const result = await executeOnWorker(
        config.streamManager,
        workerId,
        toolName,
        args,
      );

      // Check if execution resulted in an error
      if (result.error) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: result.error,
              }),
            },
          ],
          isError: true,
        };
      }

      // Return successful result
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result.result),
          },
        ],
        isError: false,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code: "execution_error",
                message:
                  error instanceof Error ? error.message : "Unknown error",
              },
            }),
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

/**
 * Get a worker by ID from the database
 *
 * @param db - Database instance
 * @param workerId - Worker ID
 * @returns Worker or null if not found
 */
async function getWorkerById(
  db: Database,
  workerId: string,
): Promise<Worker | null> {
  const result = await db.query<any>(
    "SELECT * FROM workers WHERE id = $1 AND status = 'online'",
    [workerId],
  );

  if (result.rows.length === 0 || !result.rows[0]) {
    return null;
  }

  const row = result.rows[0];
  return {
    id: row.id,
    name: row.name ?? null,
    secretHash: row.secret_hash,
    platform: row.platform
      ? typeof row.platform === "string"
        ? JSON.parse(row.platform)
        : row.platform
      : null,
    capabilities: row.capabilities ?? [],
    tools: row.tools
      ? typeof row.tools === "string"
        ? JSON.parse(row.tools)
        : row.tools
      : null,
    status: row.status,
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  };
}

/**
 * Get a tool definition from a worker
 *
 * @param worker - Worker to search
 * @param toolName - Name of the tool
 * @returns Tool definition or null if not found
 */
function getToolFromWorker(
  worker: Worker,
  toolName: string,
): ToolDefinition | null {
  if (!worker.tools || !Array.isArray(worker.tools)) {
    return null;
  }

  const tool = (worker.tools as ToolDefinition[]).find(
    (t) => t.name === toolName,
  );
  return tool || null;
}
