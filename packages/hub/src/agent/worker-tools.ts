/**
 * Worker Tools Converter - converts worker tool definitions to AI SDK format
 *
 * Handles:
 * - Converting JSON Schema to Zod schemas
 * - Creating AI SDK tool definitions from worker tools
 * - Routing tool execution to workers
 * - Automatic approval based on destructiveHint annotation
 *
 * Tool Naming:
 * - Tools are exposed with their simple names (e.g., "obsidian_get-vault-diff")
 * - No worker prefix is added - the hub handles routing internally
 * - If multiple workers provide the same tool, the first online worker wins
 */

import type { ToolDefinition } from '@remy/core/types/tool'
import type { Tool } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'

import type { ApprovalManager } from '../approval/manager.js'
import type { HubDatabase } from '../db/drizzle-client.js'
import {
  clearToolExecutionContext,
  executeOnWorker,
  setToolExecutionContext,
} from '../mcp/executor.js'
import { getOnlineWorkers } from '../registry/workers.js'
import { createTaskTools } from './task-tools.js'
import { createHabitCheckinTools } from './tools/habit-checkin.js'

// Re-export context functions for use by the agent
export { setToolExecutionContext, clearToolExecutionContext }

/**
 * Tracks which worker provides each tool for routing
 */
const toolToWorkerMap = new Map<string, string>()

/**
 * JSON Schema property definition
 */
interface JsonSchemaProperty {
  type?: string
  description?: string
  [key: string]: unknown
}

/**
 * Converts a JSON Schema to a Zod schema (simplified)
 * For complex schemas, consider using a library like json-schema-to-zod
 */
function jsonSchemaToZod(jsonSchema: Record<string, unknown>): z.ZodTypeAny {
  // Simplified conversion - extend as needed
  if (!jsonSchema || jsonSchema.type !== 'object') {
    return z.object({}).passthrough()
  }

  const shape: Record<string, z.ZodTypeAny> = {}
  const properties = (jsonSchema.properties ?? {}) as Record<string, JsonSchemaProperty>
  const required = new Set((jsonSchema.required ?? []) as string[])

  for (const [key, prop] of Object.entries(properties)) {
    let zodType: z.ZodTypeAny

    switch (prop.type) {
      case 'string':
        zodType = z.string()
        break
      case 'number':
        zodType = z.number()
        break
      case 'integer':
        zodType = z.number().int()
        break
      case 'boolean':
        zodType = z.boolean()
        break
      case 'array':
        zodType = z.array(z.any())
        break
      case 'object':
        zodType = z.object({}).passthrough()
        break
      default:
        zodType = z.any()
    }

    if (prop.description) {
      zodType = zodType.describe(prop.description)
    }

    if (!required.has(key)) {
      zodType = zodType.optional()
    }

    shape[key] = zodType
  }

  return z.object(shape)
}

/**
 * Creates AI SDK tools from worker tool definitions
 *
 * Tools are exposed with their simple names (no worker prefix).
 * If multiple workers provide the same tool, the first online worker wins.
 * The hub tracks which worker provides each tool for routing.
 */
export async function createWorkerTools(
  _db: HubDatabase,
  _approvalManager?: ApprovalManager
): Promise<Record<string, Tool>> {
  const tools: Record<string, Tool> = {}

  const workers = await getOnlineWorkers()

  // Clear the routing map and rebuild it (preserves hub-native tools)
  toolToWorkerMap.clear()

  // Add hub-native tools first (these have direct database access)
  // Task tools need the hub's database, so they run here instead of on workers
  const taskTools = createTaskTools()
  for (const [toolName, taskTool] of Object.entries(taskTools)) {
    tools[toolName] = taskTool
    toolToWorkerMap.set(toolName, 'hub-native')
  }

  // Add habit check-in tools (hub-native)
  const habitTools = createHabitCheckinTools()
  for (const [toolName, habitTool] of Object.entries(habitTools)) {
    tools[toolName] = habitTool
    toolToWorkerMap.set(toolName, 'hub-native')
  }

  for (const worker of workers) {
    const workerTools = worker.tools as ToolDefinition[]

    if (!workerTools || !Array.isArray(workerTools)) {
      continue
    }

    for (const workerTool of workerTools) {
      // Use simple tool name without worker prefix
      const toolName = workerTool.name

      // Validate tool name against Anthropic's pattern
      const validPattern = /^[a-zA-Z0-9_-]{1,128}$/
      if (!validPattern.test(toolName)) {
        console.error(`[worker-tools] INVALID tool name: "${toolName}" (worker: ${worker.id})`)
        continue // Skip invalid tool names
      }

      // Skip if another worker already provides this tool
      if (tools[toolName]) {
        console.log(
          `[worker-tools] Tool "${toolName}" already provided by ${toolToWorkerMap.get(toolName)}, skipping ${worker.id}`
        )
        continue
      }

      // Track which worker provides this tool
      toolToWorkerMap.set(toolName, worker.id)

      const needsApproval = workerTool.annotations?.destructiveHint === true

      tools[toolName] = tool({
        description: workerTool.description,
        inputSchema: jsonSchemaToZod(workerTool.inputSchema),
        needsApproval,
        execute: async (args) => {
          const startTime = Date.now()
          try {
            // Look up which worker provides this tool at execution time
            const workerId = toolToWorkerMap.get(toolName)
            if (!workerId) {
              console.error(`[worker-tools] No worker available for tool: ${toolName}`)
              return { error: `No worker available for tool: ${toolName}` }
            }

            // Debug: Log args received from AI SDK
            const argKeys = args && typeof args === 'object' ? Object.keys(args) : []
            const hasContent = args && 'content' in args
            const contentValue = (args as Record<string, unknown>)?.content
            const contentInfo =
              contentValue === undefined
                ? 'undefined'
                : contentValue === null
                  ? 'null'
                  : typeof contentValue === 'string'
                    ? `string(${contentValue.length} chars)`
                    : `${typeof contentValue}`
            console.log(
              `[worker-tools] Executing ${toolName} on worker ${workerId} (args keys: [${argKeys.join(', ')}], hasContent: ${hasContent}, content: ${contentInfo})`
            )

            const result = await executeOnWorker(workerId, toolName, args, 30000 /* timeout */)

            const duration = Date.now() - startTime
            if (result.error) {
              console.error(
                `[worker-tools] Tool ${toolName} failed after ${duration}ms:`,
                result.error.message
              )
              return { error: result.error.message }
            }

            console.log(`[worker-tools] Tool ${toolName} completed in ${duration}ms`)
            return result.result
          } catch (error) {
            const duration = Date.now() - startTime
            const errorMsg = error instanceof Error ? error.message : 'Tool execution failed'
            console.error(
              `[worker-tools] Tool ${toolName} threw error after ${duration}ms:`,
              errorMsg
            )
            return {
              error: errorMsg,
            }
          }
        },
      })
    }
  }

  return tools
}

/**
 * Get the worker ID that provides a specific tool
 * Useful for debugging and monitoring
 */
export function getWorkerForTool(toolName: string): string | undefined {
  return toolToWorkerMap.get(toolName)
}

/**
 * Refreshes worker tools when workers register/unregister
 */
export async function refreshWorkerTools(
  db: HubDatabase,
  approvalManager?: ApprovalManager
): Promise<Record<string, Tool>> {
  return createWorkerTools(db, approvalManager)
}
