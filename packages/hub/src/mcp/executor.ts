/**
 * MCP Tool Executor - Routes MCP tool calls to workers via StreamManager
 *
 * Handles:
 * - Publishing tool.call commands to workers
 * - Tracking pending calls with timeout
 * - Receiving tool.result events from workers
 * - Trace context propagation for distributed tracing
 */

import type { ToolResultEvent } from '@remy/core/protocol/worker'
import type { TraceContext } from '@remy/core/tracing'
import { generateId } from '@remy/core/utils/id'
import type { StreamManager } from '../streams/index.js'

/**
 * Pending call tracker
 */
interface PendingCall {
  resolve: (result: ToolResultEvent) => void
  reject: (error: Error) => void
  timeout: ReturnType<typeof setTimeout>
}

/**
 * Map of call ID to pending promise handlers
 */
const pendingCalls = new Map<string, PendingCall>()

/**
 * Execute a tool call on a worker via StreamManager
 *
 * @param streamManager - StreamManager instance for publishing commands
 * @param workerId - Worker ID to execute on
 * @param toolName - Name of the tool (without remy:workerId: prefix)
 * @param args - Tool arguments
 * @param timeoutMs - Timeout in milliseconds (default: 30000)
 * @param traceContext - Optional trace context for distributed tracing
 * @returns Promise resolving to tool result
 */
export async function executeOnWorker(
  streamManager: StreamManager,
  workerId: string,
  toolName: string,
  args: unknown,
  timeoutMs = 30000,
  traceContext?: TraceContext
): Promise<ToolResultEvent> {
  const callId = generateId('tc_')

  // Send command to worker via SSE with trace context
  streamManager.publish('worker', workerId, {
    type: 'tool.call',
    callId,
    tool: toolName,
    arguments: args,
    traceContext,
  })

  // Wait for result with timeout
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingCalls.delete(callId)
      reject(new Error(`Tool execution timeout after ${timeoutMs}ms`))
    }, timeoutMs)

    pendingCalls.set(callId, { resolve, reject, timeout })
  })
}

/**
 * Handle a tool result event from a worker
 *
 * This should be called by the hub when it receives a tool.result event
 * from a worker's SSE stream.
 *
 * @param result - Tool result event from worker
 */
export function handleWorkerResult(result: ToolResultEvent): void {
  const pending = pendingCalls.get(result.callId)
  if (pending) {
    clearTimeout(pending.timeout)
    pending.resolve(result)
    pendingCalls.delete(result.callId)
  }
}

/**
 * Get count of pending calls (for monitoring/debugging)
 */
export function getPendingCallCount(): number {
  return pendingCalls.size
}

/**
 * Clear all pending calls (for cleanup/shutdown)
 */
export function clearAllPendingCalls(): void {
  for (const pending of pendingCalls.values()) {
    clearTimeout(pending.timeout)
    pending.reject(new Error('Server shutting down'))
  }
  pendingCalls.clear()
}
