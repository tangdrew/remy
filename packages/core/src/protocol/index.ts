/**
 * @remy/core protocol message types
 *
 * Message types and utilities for communication between Hub, Workers, and Clients.
 * Real-time events are sent via SSE (assistant.streaming.* events).
 */

// Client protocol (Hub ↔ Client)
export type {
  ApprovalRequestedEvent,
  ApprovalResolveCommand,
  AssistantStreamingDeltaEvent,
  AssistantStreamingEndEvent,
  AssistantStreamingStartEvent,
  ClientCommand,
  ClientEvent,
  MessageEvent,
  MessageSendCommand,
  ThreadCancelCommand,
  ThreadCompletedEvent,
  ThreadCreatedEvent,
  ToolCallingEvent,
  ToolProgressEvent,
  ToolResultEvent as ClientToolResultEvent,
  WorkerStatusEvent,
} from './client'
export {
  isApprovalRequestedEvent,
  isApprovalResolveCommand,
  isAssistantStreamingDeltaEvent,
  isAssistantStreamingEndEvent,
  isAssistantStreamingStartEvent,
  isMessageEvent,
  isMessageSendCommand,
  isThreadCancelCommand,
  isThreadCompletedEvent,
  isThreadCreatedEvent,
  isToolCallingEvent,
  isToolProgressEvent,
  isToolResultEvent as isClientToolResultEvent,
  isWorkerStatusEvent,
} from './client'
// Worker protocol (Hub ↔ Worker)
export type {
  ToolCallCommand,
  ToolCancelCommand,
  ToolResultEvent as WorkerToolResultEvent,
  WorkerCommand,
  WorkerEvent,
  WorkerHeartbeatEvent,
  WorkerRegisterEvent,
} from './worker'
export {
  isToolCallCommand,
  isToolCancelCommand,
  isToolResultEvent as isWorkerToolResultEvent,
  isWorkerHeartbeatEvent,
  isWorkerRegisterEvent,
} from './worker'
// Command protocol (Thread and system commands)
export type {
  Command,
  ThreadUpdateToolConfigCommand,
} from './commands'
export { isThreadUpdateToolConfigCommand } from './commands'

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
  entity: 'worker' | 'client' | null
  id: string | null
  direction: 'commands' | 'events' | null
} {
  const workerCommandMatch = path.match(/^\/worker\/([^/]+)\/commands$/)
  if (workerCommandMatch) {
    return {
      entity: 'worker' as const,
      id: workerCommandMatch[1] ?? null,
      direction: 'commands' as const,
    }
  }

  const workerEventMatch = path.match(/^\/worker\/([^/]+)\/events$/)
  if (workerEventMatch) {
    return {
      entity: 'worker' as const,
      id: workerEventMatch[1] ?? null,
      direction: 'events' as const,
    }
  }

  const clientEventMatch = path.match(/^\/client\/([^/]+)\/events$/)
  if (clientEventMatch) {
    return {
      entity: 'client' as const,
      id: clientEventMatch[1] ?? null,
      direction: 'events' as const,
    }
  }

  const clientCommandMatch = path.match(/^\/client\/([^/]+)\/commands$/)
  if (clientCommandMatch) {
    return {
      entity: 'client' as const,
      id: clientCommandMatch[1] ?? null,
      direction: 'commands' as const,
    }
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
