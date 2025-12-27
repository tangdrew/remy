/**
 * Worker Tools Converter - converts worker tool definitions to AI SDK format
 *
 * Handles:
 * - Converting JSON Schema to Zod schemas
 * - Creating AI SDK tool definitions from worker tools
 * - Routing tool execution to workers via StreamManager
 * - Automatic approval based on destructiveHint annotation
 * - Trace context propagation for distributed tracing
 */

import type { ToolDefinition } from '@remy/core/types/tool'
import { createTraceContext, runWithSpan } from '@remy/core/tracing'
import type { Tool } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'
import type { ApprovalManager } from '../approval/manager.js'
import type { HubDatabase } from '../db/drizzle-client.js'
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
 * Creates AI SDK tools from worker tool definitions
 */
export async function createWorkerTools(
  _db: HubDatabase,
  streamManager: StreamManager,
  _approvalManager?: ApprovalManager
): Promise<Record<string, Tool>> {
  const tools: Record<string, Tool> = {}
  const workers = getOnlineWorkers()

  for (const worker of workers) {
    const workerTools = worker.tools as ToolDefinition[]

    if (!workerTools || !Array.isArray(workerTools)) {
      continue
    }

    for (const workerTool of workerTools) {
      // Use underscore as separator to comply with Anthropic's tool naming:
      // Pattern must be ^[a-zA-Z0-9_-]{1,128}$ (no colons allowed)
      const toolName = `${worker.id}__${workerTool.name}`

      // Validate tool name against Anthropic's pattern
      const validPattern = /^[a-zA-Z0-9_-]{1,128}$/
      if (!validPattern.test(toolName)) {
        console.error(
          `[worker-tools] INVALID tool name: "${toolName}" (worker: ${worker.id}, tool: ${workerTool.name})`
        )
        continue // Skip invalid tool names
      }

      const needsApproval = workerTool.annotations?.destructiveHint === true

      tools[toolName] = tool({
        description: workerTool.description,
        inputSchema: jsonSchemaToZod(workerTool.inputSchema),
        needsApproval,
        execute: async (args) => {
          // Wrap tool execution in a traced span for distributed tracing
          return runWithSpan(
            {
              name: `tool.route.${workerTool.name}`,
              component: 'hub',
              attributes: {
                tool: workerTool.name,
                workerId: worker.id,
              },
            },
            async (spanHandle) => {
              try {
                // Get trace context for propagation to worker
                const traceContext = spanHandle.getTraceContext()

                const result = await executeOnWorker(
                  streamManager,
                  worker.id,
                  workerTool.name,
                  args,
                  30000, // timeout
                  traceContext
                )

                if (result.error) {
                  spanHandle.addAttribute('error', result.error.message)
                  return { error: result.error.message }
                }

                spanHandle.addEvent('tool.result.received')
                return result.result
              } catch (error) {
                spanHandle.addAttribute('error', error instanceof Error ? error.message : 'unknown')
                return {
                  error: error instanceof Error ? error.message : 'Tool execution failed',
                }
              }
            }
          )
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
  db: HubDatabase,
  streamManager: StreamManager,
  approvalManager?: ApprovalManager
): Promise<Record<string, Tool>> {
  return createWorkerTools(db, streamManager, approvalManager)
}
