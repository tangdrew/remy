/**
 * @remy/core protocol message types
 * 
 * Message types and utilities for Durable Streams communication
 * between Hub, Workers, and Clients.
 */

// Worker protocol (Hub ↔ Worker)
export type {
  WorkerCommand,
  ToolCallCommand,
  ToolCancelCommand,
  WorkerEvent,
  WorkerRegisterEvent,
  WorkerHeartbeatEvent,
  ToolResultEvent as WorkerToolResultEvent,
} from "./worker"

export {
  isToolCallCommand,
  isToolCancelCommand,
  isWorkerRegisterEvent,
  isWorkerHeartbeatEvent,
  isToolResultEvent as isWorkerToolResultEvent,
} from "./worker"

// Client protocol (Hub ↔ Client)
export type {
  ClientEvent,
  MessageEvent,
  ToolCallingEvent,
  ToolResultEvent as ClientToolResultEvent,
  ApprovalRequestedEvent,
  ThreadCompletedEvent,
  WorkerStatusEvent,
  ClientCommand,
  MessageSendCommand,
  ApprovalResolveCommand,
  ThreadCancelCommand,
} from "./client"

export {
  isMessageEvent,
  isToolCallingEvent,
  isToolResultEvent as isClientToolResultEvent,
  isApprovalRequestedEvent,
  isThreadCompletedEvent,
  isWorkerStatusEvent,
  isMessageSendCommand,
  isApprovalResolveCommand,
  isThreadCancelCommand,
} from "./client"

// ============================================================================
// Utility Types for Message Routing
// ============================================================================

/**
 * Stream path templates for routing messages
 */
export const STREAM_PATHS = {
  workerCommands: (workerId: string) => `/worker/${workerId}/commands`,
  workerEvents: (workerId: string) => `/worker/${workerId}/events`,
  clientEvents: (clientId: string) => `/client/${clientId}/events`,
  clientCommands: (clientId: string) => `/client/${clientId}/commands`,
} as const

/**
 * Extract entity ID from stream path
 */
export function parseStreamPath(path: string): {
  entity: "worker" | "client" | null
  id: string | null
  direction: "commands" | "events" | null
} {
  const workerCommandMatch = path.match(/^\/worker\/([^/]+)\/commands$/)
  if (workerCommandMatch) {
    return { entity: "worker" as const, id: workerCommandMatch[1] ?? null, direction: "commands" as const }
  }

  const workerEventMatch = path.match(/^\/worker\/([^/]+)\/events$/)
  if (workerEventMatch) {
    return { entity: "worker" as const, id: workerEventMatch[1] ?? null, direction: "events" as const }
  }

  const clientEventMatch = path.match(/^\/client\/([^/]+)\/events$/)
  if (clientEventMatch) {
    return { entity: "client" as const, id: clientEventMatch[1] ?? null, direction: "events" as const }
  }

  const clientCommandMatch = path.match(/^\/client\/([^/]+)\/commands$/)
  if (clientCommandMatch) {
    return { entity: "client" as const, id: clientCommandMatch[1] ?? null, direction: "commands" as const }
  }

  return { entity: null, id: null, direction: null }
}

/**
 * Type-safe message envelope for stream transmission
 */
export interface MessageEnvelope<T> {
  timestamp: string
  payload: T
}

/**
 * Wrap a message in an envelope for transmission
 */
export function envelopeMessage<T>(payload: T): MessageEnvelope<T> {
  return {
    timestamp: new Date().toISOString(),
    payload,
  }
}

/**
 * Extract payload from message envelope
 */
export function unwrapMessage<T>(envelope: MessageEnvelope<T>): T {
  return envelope.payload
}
