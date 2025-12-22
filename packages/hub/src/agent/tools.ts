/**
 * Tool routing and management for MCP server
 *
 * Handles:
 * - Aggregating tools from online workers
 * - Routing tool calls to appropriate workers
 */

import type { ToolDefinition } from '@remy/core/types/tool'
import type { Worker } from '@remy/core/types/worker'
import type { Store } from '../db/client.js'
import { getOnlineWorkers, getWorkerByTool } from '../registry/workers.js'

/**
 * Get all available tools from online workers
 *
 * Aggregates tools from all currently online workers.
 *
 * @param db - Database instance
 * @returns Array of tools in MCP format
 */
export async function getAvailableTools(store: Store): Promise<ToolDefinition[]> {
  const workers = await getOnlineWorkers(store)
  const tools: ToolDefinition[] = []

  for (const worker of workers) {
    if (!worker.tools || !Array.isArray(worker.tools)) {
      continue
    }

    for (const tool of worker.tools as ToolDefinition[]) {
      tools.push(tool)
    }
  }

  return tools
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
export async function routeToolCall(store: Store, toolName: string): Promise<Worker | null> {
  return await getWorkerByTool(store, toolName)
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
export async function findWorkerForTool(store: Store, toolName: string): Promise<Worker | null> {
  return await routeToolCall(store, toolName)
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
