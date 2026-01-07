/**
 * MCP Server - Exposes worker tools to OpenCode via Model Context Protocol
 *
 * Handles:
 * - tools/list: Dynamic tool listing from worker registry
 * - tools/call: Route calls to workers with approval flow
 * - Standalone-testable MCP server implementation
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import type { ToolDefinition } from '@remy/core/types/tool'
import type { Worker } from '@remy/core/types/worker'
import type { ApprovalManager } from '../approval/manager.js'
import type { StreamManager } from '../streams/index.js'
import { getWorker } from '../registry/workers.js'
import { executeOnWorker } from './executor.js'
import { getAvailableTools, parseToolName } from './tools.js'

/**
 * Configuration for Remy MCP Server
 */
export interface RemyMcpServerConfig {
  streamManager: StreamManager
  approvalManager: ApprovalManager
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
export async function createRemyMcpServer(config: RemyMcpServerConfig): Promise<Server> {
  const server = new Server(
    {
      name: 'remy-workers',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  )

  /**
   * Handler: tools/list
   *
   * Returns all available tools from online workers.
   * Tools are dynamically queried from the worker registry.
   */
  server.setRequestHandler(ListToolsRequestSchema, async (_request) => {
    const tools = await getAvailableTools()

    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    }
  })

  /**
   * Handler: tools/call
   *
   * Routes tool calls to appropriate workers via StreamManager.
   * Handles approval flow for destructive operations.
   */
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params

    // Parse tool name: remy:workerId:toolName
    const parsed = parseToolName(name)
    if (!parsed) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: {
                code: 'invalid_tool_name',
                message: `Invalid tool name format: ${name}. Expected remy:workerId:toolName`,
              },
            }),
          },
        ],
        isError: true,
      }
    }

    const { workerId, toolName } = parsed

    // Get worker to find tool definition
    const worker = await getWorker(workerId)
    if (!worker || worker.status !== 'online') {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: {
                code: 'worker_not_found',
                message: `Worker ${workerId} not found or offline`,
              },
            }),
          },
        ],
        isError: true,
      }
    }

    // Find tool definition for approval check
    const toolDef = getToolFromWorker(worker, toolName)
    if (!toolDef) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: {
                code: 'tool_not_found',
                message: `Tool ${toolName} not found on worker ${workerId}`,
              },
            }),
          },
        ],
        isError: true,
      }
    }

    // Check if approval is required
    if (toolDef.annotations?.destructiveHint) {
      // Note: In full implementation, we'd need thread context
      // For MCP, we use placeholder client ID since MCP doesn't have client context
      const toolCallId = `mcp_${Date.now()}`
      const approved = await config.approvalManager.requestApproval(
        'mcp_thread', // threadId - placeholder for MCP context
        'mcp_client', // clientId - placeholder for MCP context
        toolCallId,
        toolName,
        args
      )

      if (!approved) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: {
                  code: 'approval_denied',
                  message: 'Tool execution denied',
                },
              }),
            },
          ],
          isError: true,
        }
      }
    }

    // Execute tool on worker
    try {
      const result = await executeOnWorker(config.streamManager, workerId, toolName, args)

      // Check if execution resulted in an error
      if (result.error) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: result.error,
              }),
            },
          ],
          isError: true,
        }
      }

      // Return successful result
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.result),
          },
        ],
        isError: false,
      }
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: {
                code: 'execution_error',
                message: error instanceof Error ? error.message : 'Unknown error',
              },
            }),
          },
        ],
        isError: true,
      }
    }
  })

  return server
}

/**
 * Get a tool definition from a worker
 *
 * @param worker - Worker to search
 * @param toolName - Name of the tool
 * @returns Tool definition or null if not found
 */
function getToolFromWorker(worker: Worker, toolName: string): ToolDefinition | null {
  if (!worker.tools || !Array.isArray(worker.tools)) {
    return null
  }

  const tool = (worker.tools as ToolDefinition[]).find((t) => t.name === toolName)
  return tool || null
}
