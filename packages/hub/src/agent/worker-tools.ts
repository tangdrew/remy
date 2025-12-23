/**
 * Worker Tools Converter - converts worker tool definitions to AI SDK format
 *
 * Handles:
 * - Converting JSON Schema to Zod schemas
 * - Creating AI SDK tool definitions from worker tools
 * - Routing tool execution to workers via StreamManager
 * - Automatic approval based on destructiveHint annotation
 */

import type { CoreTool } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'
import type { ToolDefinition } from '@remy/core/types/tool'
import type { Store } from '../db/client.js'
import { executeOnWorker } from '../mcp/executor.js'
import { getOnlineWorkers } from '../registry/workers.js'
import type { StreamManager } from '../streams/index.js'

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
 * Approval manager interface (placeholder for future implementation)
 */
interface ApprovalManager {
  // Future: methods for handling approvals
  [key: string]: unknown
}

/**
 * Creates AI SDK tools from worker tool definitions
 */
export async function createWorkerTools(
  store: Store,
  streamManager: StreamManager,
  _approvalManager?: ApprovalManager
): Promise<Record<string, CoreTool>> {
  const tools: Record<string, CoreTool> = {}
  const workers = await getOnlineWorkers(store)

  for (const worker of workers) {
    const workerTools = worker.tools as ToolDefinition[]

    if (!workerTools || !Array.isArray(workerTools)) {
      continue
    }

    for (const workerTool of workerTools) {
      const toolName = `${worker.id}:${workerTool.name}`
      const needsApproval = workerTool.annotations?.destructiveHint === true

      tools[toolName] = tool({
        description: workerTool.description,
        inputSchema: jsonSchemaToZod(workerTool.inputSchema),
        needsApproval,
        execute: async (args) => {
          try {
            const result = await executeOnWorker(
              streamManager,
              worker.id,
              workerTool.name,
              args,
              30000 // timeout
            )

            if (result.error) {
              return { error: result.error.message }
            }

            return result.result
          } catch (error) {
            return {
              error: error instanceof Error ? error.message : 'Tool execution failed',
            }
          }
        },
      })
    }
  }

  return tools
}

/**
 * Refreshes worker tools when workers register/unregister
 */
export async function refreshWorkerTools(
  store: Store,
  streamManager: StreamManager,
  approvalManager?: ApprovalManager
): Promise<Record<string, CoreTool>> {
  return createWorkerTools(store, streamManager, approvalManager)
}
