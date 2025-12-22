/**
 * Tool routing and management for agent runner
 *
 * Handles:
 * - Aggregating tools from online workers
 * - Routing tool calls to appropriate workers
 * - Converting worker tools to Anthropic-compatible format
 */

import type { ToolDefinition } from '@remy/core/types/tool'
import type { Worker } from '@remy/core/types/worker'
import { getOnlineWorkers, getWorkerByTool } from '../registry/workers.js'
import type { Database } from '../db/client.js'

/**
 * Tool formatted for Anthropic SDK
 */
export interface AnthropicTool {
  name: string
  description: string
  input_schema: {
    type: 'object'
    properties?: Record<string, any>
    required?: string[]
  }
}

/**
 * Get all available tools from online workers
 *
 * Aggregates tools from all currently online workers and converts them
 * to Anthropic-compatible format.
 *
 * @param db - Database instance
 * @returns Array of tools in Anthropic format
 */
export async function getAvailableTools(db: Database): Promise<AnthropicTool[]> {
  const workers = await getOnlineWorkers(db)
  const tools: AnthropicTool[] = []

  for (const worker of workers) {
    if (!worker.tools || !Array.isArray(worker.tools)) {
      continue
    }

    for (const tool of worker.tools as ToolDefinition[]) {
      tools.push(convertToAnthropicTool(tool))
    }
  }

  return tools
}

/**
 * Convert MCP tool definition to Anthropic format
 *
 * @param tool - Tool definition from worker
 * @returns Tool in Anthropic SDK format
 */
function convertToAnthropicTool(tool: ToolDefinition): AnthropicTool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: {
      type: 'object',
      properties: tool.inputSchema.properties,
      required: tool.inputSchema.required,
    },
  }
}

/**
 * Route a tool call to an appropriate worker
 *
 * Finds an online worker that provides the requested tool.
 * If multiple workers provide it, returns the first match.
 *
 * @param db - Database instance
 * @param toolName - Name of the tool to route
 * @returns Worker that can handle the tool, or null if none found
 */
export async function routeToolCall(db: Database, toolName: string): Promise<Worker | null> {
  return await getWorkerByTool(db, toolName)
}

/**
 * Find a worker that provides a specific tool
 *
 * This is an alias for routeToolCall for clarity in different contexts.
 *
 * @param db - Database instance
 * @param toolName - Name of the tool to find
 * @returns Worker that provides the tool, or null if not found
 */
export async function findWorkerForTool(db: Database, toolName: string): Promise<Worker | null> {
  return await routeToolCall(db, toolName)
}

/**
 * Check if a tool requires approval based on its annotations
 *
 * @param tool - Tool definition
 * @returns True if the tool requires approval
 */
export function requiresApproval(tool: ToolDefinition): boolean {
  return tool.annotations?.destructiveHint === true
}

/**
 * Get tool definition from a worker
 *
 * @param worker - Worker to search
 * @param toolName - Name of the tool to find
 * @returns Tool definition if found, null otherwise
 */
export function getToolFromWorker(worker: Worker, toolName: string): ToolDefinition | null {
  if (!worker.tools || !Array.isArray(worker.tools)) {
    return null
  }

  const tool = (worker.tools as ToolDefinition[]).find((t) => t.name === toolName)
  return tool || null
}
