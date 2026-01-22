/**
 * MCP Tool Executor - Routes MCP tool calls to workers
 *
 * Handles:
 * - Creating pending tool_call message parts for workers to find
 * - Polling the database for results (workers update via submit-result API)
 * - Trace context propagation for distributed tracing
 *
 * Architecture:
 * 1. Agent calls executeOnWorker with tool info and current message context
 * 2. Executor creates a pending message_part with type='tool_call'
 * 3. Worker polls /api/workers/:id/poll-tasks, finds the pending part
 * 4. Worker executes and submits result via /api/workers/:id/submit-result
 * 5. Executor polls the database until the part is completed/errored
 * 6. Returns the result to the AI SDK
 */

import type { ToolResultEvent } from '@remy/core/protocol/worker'
import type { TraceContext } from '@remy/core/tracing'
import { generateId } from '@remy/core/utils/id'
import { eq } from 'drizzle-orm'
import { messageParts } from '../db/drizzle-schema.js'
import { getDb } from '../db/instance.js'
import { createPart, type PartStatus } from '../db/queries/message-parts.js'

/**
 * Tool execution context - stores the current message context for tool execution
 * This is set by the agent before calling streamText and used by executeOnWorker
 */
interface ToolExecutionContext {
  messageId: string
  threadId: string
  /** Part index counter - incremented for each tool call */
  nextPartIndex: number
}

let currentContext: ToolExecutionContext | null = null

/**
 * Set the tool execution context before running the agent
 * This must be called before streamText to enable tool execution
 */
export function setToolExecutionContext(context: ToolExecutionContext): void {
  currentContext = context
}

/**
 * Get the current tool execution context
 */
export function getToolExecutionContext(): ToolExecutionContext | null {
  return currentContext
}

/**
 * Clear the tool execution context after agent run completes
 */
export function clearToolExecutionContext(): void {
  currentContext = null
}

/**
 * Increment and get the next part index
 */
export function getNextPartIndex(): number {
  if (!currentContext) {
    throw new Error('No tool execution context set')
  }
  return currentContext.nextPartIndex++
}

/**
 * Execute a tool call on a worker
 *
 * Creates a pending message_part in the database, then polls until the worker
 * completes it. Workers find pending parts via poll-tasks and update them via
 * submit-result.
 *
 * @param workerId - Worker ID to execute on
 * @param toolName - Name of the tool (without remy:workerId: prefix)
 * @param args - Tool arguments
 * @param timeoutMs - Timeout in milliseconds (default: 30000)
 * @param toolCallId - AI SDK's tool call ID (used for tracking)
 * @param traceContext - Optional trace context for distributed tracing
 * @returns Promise resolving to tool result
 */
export async function executeOnWorker(
  workerId: string,
  toolName: string,
  args: unknown,
  timeoutMs = 30000,
  toolCallId?: string,
  traceContext?: TraceContext
): Promise<ToolResultEvent> {
  const context = currentContext

  if (!context) {
    // No context set - fall back to error
    console.error('[executor] No tool execution context set - cannot execute tool')
    return {
      type: 'tool.result',
      callId: toolCallId || generateId('tc_'),
      error: { message: 'No tool execution context set' },
    }
  }

  const partId = generateId('part_')
  const callId = toolCallId || generateId('tc_')
  const partIndex = getNextPartIndex()

  // Debug: Log args before storing
  const argsKeys = args && typeof args === 'object' ? Object.keys(args as object) : []
  const argsJson = JSON.stringify(args)?.slice(0, 200)
  console.log(
    `[executor] Creating pending tool call: ${toolName} (part: ${partId}, call: ${callId}, args keys: [${argsKeys.join(', ')}], args: ${argsJson})`,
    traceContext
  )

  try {
    // Create a pending message_part for the worker to find
    // Ensure args is always an object (API requires non-null input)
    const toolArgs = args && typeof args === 'object' ? args : {}
    await createPart({
      id: partId,
      messageId: context.messageId,
      partIndex,
      type: 'tool_call',
      status: 'pending',
      toolCallId: callId,
      toolName,
      toolArguments: toolArgs,
      workerId, // Pre-assign to specific worker
    })

    console.log(
      `[executor] Created pending part ${partId} for tool ${toolName}, polling for completion...`
    )

    // Poll the database for completion
    const POLL_INTERVAL_MS = 100 // Check every 100ms
    const startTime = Date.now()
    const db = getDb()

    while (Date.now() - startTime < timeoutMs) {
      // Check the part status
      const [part] = await db
        .select()
        .from(messageParts)
        .where(eq(messageParts.id, partId))
        .limit(1)

      if (!part) {
        // Part was deleted - unusual but handle it
        return {
          type: 'tool.result',
          callId,
          error: { message: 'Tool call part was deleted' },
        }
      }

      const status = part.status as PartStatus

      if (status === 'completed') {
        console.log(`[executor] Tool ${toolName} completed successfully`)
        return {
          type: 'tool.result',
          callId,
          result: part.tool_result,
        }
      }

      if (status === 'error') {
        console.log(`[executor] Tool ${toolName} failed with error`)
        return {
          type: 'tool.result',
          callId,
          error: part.tool_error as { message: string },
        }
      }

      // Still pending or streaming - wait and check again
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
    }

    // Timeout - update the part to error status
    console.error(`[executor] Tool ${toolName} timed out after ${timeoutMs}ms`)

    await db
      .update(messageParts)
      .set({
        status: 'error',
        tool_error: { message: `Tool execution timeout after ${timeoutMs}ms` },
        completed_at: new Date().toISOString(),
      })
      .where(eq(messageParts.id, partId))

    return {
      type: 'tool.result',
      callId,
      error: { message: `Tool execution timeout after ${timeoutMs}ms` },
    }
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Tool execution failed'
    console.error(`[executor] Error executing tool ${toolName}:`, errorMsg)

    return {
      type: 'tool.result',
      callId,
      error: { message: errorMsg },
    }
  }
}

/**
 * Handle a tool result event from a worker
 *
 * @deprecated Workers now update the database directly via submit-result API.
 * This function is kept for backwards compatibility but is no longer used.
 */
export function handleWorkerResult(result: ToolResultEvent): void {
  console.warn('[executor] handleWorkerResult is deprecated - workers update database directly')
}

/**
 * Get count of pending calls (for monitoring/debugging)
 * @deprecated Use database queries instead
 */
export function getPendingCallCount(): number {
  return 0
}

/**
 * Clear all pending calls (for cleanup/shutdown)
 * @deprecated No longer needed with database-based tracking
 */
export function clearAllPendingCalls(): void {
  // No-op - parts are in database
}
