/**
 * Tool Routing Utilities
 *
 * Client-side utilities for understanding tool availability and routing.
 * The actual routing happens on the hub server, but this helps visualize
 * which workers provide which tools.
 */

import type { Worker } from '@remy/core'

/**
 * Represents a tool with its provider information
 */
export interface ToolRouteInfo {
  name: string
  description?: string
  providedBy: 'hub' | string // 'hub' for hub-native tools, or worker ID
  workerName?: string
  isHubNative: boolean
  annotations?: {
    destructiveHint?: boolean
    readOnlyHint?: boolean
  }
  inputSchema?: {
    type?: string
    properties?: Record<string, unknown>
    required?: string[]
    [key: string]: unknown
  }
}

/**
 * Hub-native tools that don't require workers
 */
const HUB_NATIVE_TOOLS = [
  'task_create',
  'task_update',
  'task_delete',
  'task_list',
  'task_reorder',
  'habit_checkin',
  'habit_get-status',
] as const

/**
 * Build a tool routing table from connected workers
 *
 * Returns a map of tool names to their provider information.
 * If multiple workers provide the same tool, the first online worker wins
 * (matching the hub's routing logic).
 */
export function buildToolRoutingTable(workers: Worker[]): Map<string, ToolRouteInfo> {
  const routingTable = new Map<string, ToolRouteInfo>()

  // Add hub-native tools first
  for (const toolName of HUB_NATIVE_TOOLS) {
    routingTable.set(toolName, {
      name: toolName,
      providedBy: 'hub',
      isHubNative: true,
    })
  }

  // Sort workers: online first to match hub routing logic
  const sortedWorkers = [...workers].sort((a, b) => {
    if (a.status === 'online' && b.status !== 'online') return -1
    if (a.status !== 'online' && b.status === 'online') return 1
    return 0
  })

  // Add worker tools
  for (const worker of sortedWorkers) {
    const tools = worker.tools as Array<{
      name: string
      description?: string
      annotations?: {
        destructiveHint?: boolean
        readOnlyHint?: boolean
      }
      inputSchema?: {
        type?: string
        properties?: Record<string, unknown>
        required?: string[]
        [key: string]: unknown
      }
    }> | null

    if (!tools || !Array.isArray(tools)) {
      continue
    }

    for (const tool of tools) {
      // Skip if tool already exists (first online worker wins)
      if (routingTable.has(tool.name)) {
        continue
      }

      routingTable.set(tool.name, {
        name: tool.name,
        description: tool.description,
        providedBy: worker.id,
        workerName: worker.name || undefined,
        isHubNative: false,
        annotations: tool.annotations,
        inputSchema: tool.inputSchema,
      })
    }
  }

  return routingTable
}

/**
 * Get tools provided by a specific worker
 */
export function getToolsForWorker(workers: Worker[], workerId: string): ToolRouteInfo[] {
  const worker = workers.find((w) => w.id === workerId)
  if (!worker) {
    return []
  }

  const tools = worker.tools as Array<{
    name: string
    description?: string
    annotations?: {
      destructiveHint?: boolean
      readOnlyHint?: boolean
    }
    inputSchema?: {
      type?: string
      properties?: Record<string, unknown>
      required?: string[]
      [key: string]: unknown
    }
  }> | null

  if (!tools || !Array.isArray(tools)) {
    return []
  }

  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    providedBy: workerId,
    workerName: worker.name || undefined,
    isHubNative: false,
    annotations: tool.annotations,
    inputSchema: tool.inputSchema,
  }))
}

/**
 * Find which worker will handle a specific tool
 * Returns null if tool is hub-native or not available
 */
export function findWorkerForTool(
  workers: Worker[],
  toolName: string
): { worker: Worker; tool: ToolRouteInfo } | null {
  const routingTable = buildToolRoutingTable(workers)
  const toolInfo = routingTable.get(toolName)

  if (!toolInfo || toolInfo.isHubNative) {
    return null
  }

  const worker = workers.find((w) => w.id === toolInfo.providedBy)
  if (!worker) {
    return null
  }

  return { worker, tool: toolInfo }
}

/**
 * Get statistics about tool availability
 */
export function getToolStatistics(workers: Worker[]): {
  totalTools: number
  hubNativeTools: number
  workerTools: number
  toolsByWorker: Record<string, number>
  conflictingTools: string[] // Tools provided by multiple workers
} {
  const routingTable = buildToolRoutingTable(workers)
  const toolsByWorker: Record<string, number> = {}
  const toolOccurrences = new Map<string, number>()

  // Count hub-native tools
  let hubNativeTools = 0
  for (const [, toolInfo] of routingTable) {
    if (toolInfo.isHubNative) {
      hubNativeTools++
    }
  }

  // Count tools by worker and find conflicts
  for (const worker of workers) {
    const tools = worker.tools as Array<{ name: string }> | null
    if (!tools || !Array.isArray(tools)) {
      continue
    }

    toolsByWorker[worker.id] = tools.length

    for (const tool of tools) {
      toolOccurrences.set(tool.name, (toolOccurrences.get(tool.name) || 0) + 1)
    }
  }

  // Find conflicting tools (provided by multiple workers)
  const conflictingTools: string[] = []
  for (const [toolName, count] of toolOccurrences) {
    if (count > 1) {
      conflictingTools.push(toolName)
    }
  }

  return {
    totalTools: routingTable.size,
    hubNativeTools,
    workerTools: routingTable.size - hubNativeTools,
    toolsByWorker,
    conflictingTools,
  }
}

/**
 * Check if a tool name is valid according to Anthropic's constraints
 * Tool names must match: ^[a-zA-Z0-9_-]{1,128}$
 */
export function isValidToolName(name: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(name)
}

/**
 * Validate all tools from workers and return invalid ones
 */
export function validateWorkerTools(workers: Worker[]): {
  valid: string[]
  invalid: Array<{ toolName: string; workerId: string; reason: string }>
} {
  const valid: string[] = []
  const invalid: Array<{ toolName: string; workerId: string; reason: string }> = []

  for (const worker of workers) {
    const tools = worker.tools as Array<{ name: string }> | null
    if (!tools || !Array.isArray(tools)) {
      continue
    }

    for (const tool of tools) {
      if (!isValidToolName(tool.name)) {
        invalid.push({
          toolName: tool.name,
          workerId: worker.id,
          reason: 'Invalid tool name format (must be [a-zA-Z0-9_-]{1,128})',
        })
      } else {
        valid.push(tool.name)
      }
    }
  }

  return { valid, invalid }
}
