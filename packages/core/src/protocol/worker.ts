/**
 * Worker Protocol - Messages between Hub and Worker
 *
 * Hub → Worker: Commands (tool calls, cancellations)
 * Worker → Hub: Events (registration, heartbeats, results)
 */

import type { TraceContext } from '../tracing'
import type { ToolDefinition, ToolError } from '../types'

// ============================================================================
// Hub → Worker Commands
// ============================================================================

/**
 * Command to execute a tool call
 */
export interface ToolCallCommand {
  type: 'tool.call'
  callId: string
  /** Part ID for result submission (from poll-tasks) */
  partId?: string
  tool: string
  arguments: unknown
  /** Trace context for distributed tracing */
  traceContext?: TraceContext
}

/**
 * Command to cancel an in-progress tool call
 */
export interface ToolCancelCommand {
  type: 'tool.cancel'
  callId: string
}

/**
 * All commands that can be sent from Hub to Worker
 */
export type WorkerCommand = ToolCallCommand | ToolCancelCommand

// ============================================================================
// Worker → Hub Events
// ============================================================================

/**
 * Event sent when worker first connects to register its capabilities
 */
export interface WorkerRegisterEvent {
  type: 'register'
  workerId: string
  name?: string
  tools: ToolDefinition[]
  capabilities: string[]
  secretHash?: string
  platform?: {
    os?: string
    arch?: string
    version?: string
    hostname?: string
  }
}

/**
 * Periodic event to indicate worker is still alive
 */
export interface WorkerHeartbeatEvent {
  type: 'heartbeat'
  timestamp: string
}

/**
 * Event sent when a tool call completes (success or failure)
 */
export interface ToolResultEvent {
  type: 'tool.result'
  callId: string
  /** Part ID for result submission (hub uses this to update the message_part) */
  partId?: string
  result?: unknown
  error?: ToolError
}

/**
 * All events that can be sent from Worker to Hub
 */
export type WorkerEvent = WorkerRegisterEvent | WorkerHeartbeatEvent | ToolResultEvent

// ============================================================================
// Type Guards
// ============================================================================

export function isToolCallCommand(cmd: WorkerCommand): cmd is ToolCallCommand {
  return cmd.type === 'tool.call'
}

export function isToolCancelCommand(cmd: WorkerCommand): cmd is ToolCancelCommand {
  return cmd.type === 'tool.cancel'
}

export function isWorkerRegisterEvent(event: WorkerEvent): event is WorkerRegisterEvent {
  return event.type === 'register'
}

export function isWorkerHeartbeatEvent(event: WorkerEvent): event is WorkerHeartbeatEvent {
  return event.type === 'heartbeat'
}

export function isToolResultEvent(event: WorkerEvent): event is ToolResultEvent {
  return event.type === 'tool.result'
}
