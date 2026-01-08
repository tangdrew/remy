/**
 * Streams module
 *
 * Provides:
 * - Durable Streams server integration
 * - Outbox publisher for reliable event publication
 * - StreamManager for SSE-based pub/sub (workers/clients)
 */

// Export Durable Streams server integration
export { startStreamServer, type StreamServer, type StreamServerOptions } from './server'

// Export outbox publisher
export { OutboxPublisher, type OutboxPublisherOptions } from './publisher'

// Export compaction workflow
export {
  compactStream,
  CompactionError,
  type CompactionResult,
  type CompactionOptions,
} from './compaction'

// Export snapshot generation
export {
  generateSnapshot,
  publishSnapshot,
  waitForPublication,
  type SnapshotEvent,
  type SnapshotMetadata,
} from './snapshots'

// Export retention policies
export {
  shouldCompact,
  DEFAULT_RETENTION_POLICY,
  CONSERVATIVE_POLICY,
  AGGRESSIVE_POLICY,
  DEV_POLICY,
  type RetentionPolicy,
  type ShouldCompactResult,
} from './retention'

/**
 * StreamManager - SSE-based pub/sub for worker and client connections
 *
 * Manages Server-Sent Events streams for bidirectional communication:
 * - Workers receive commands via SSE (DEPRECATED - workers now use HTTP polling)
 * - Clients receive events via SSE
 * - Commands from workers/clients come via POST request bodies
 *
 * @deprecated Worker SSE functionality is deprecated. Workers now use HTTP polling.
 * Client SSE functionality remains supported for streaming responses.
 *
 * Design: Deep module with simple interface
 * Core methods:
 * - subscribe() - get SSE stream for an entity
 * - publish() - send message to an entity's stream
 * - unsubscribe() - clean up when connection closes
 *
 * Streaming methods:
 * - streamToClients() - stream LLM responses as they arrive
 * - streamToolProgress() - stream tool execution progress
 *
 * The streaming methods ensure proper cleanup on client disconnect,
 * preventing writes to closed connections.
 */

import type { ClientEvent, WorkerCommand } from '@remy/core/protocol'

/**
 * SSE message format
 */
interface SSEMessage {
  id?: string
  event?: string
  data: string
  retry?: number
}

/**
 * Stream subscription - represents an active SSE connection
 */
interface StreamSubscription {
  /** Entity type (worker or client) */
  type: 'worker' | 'client'
  /** Entity ID (client or worker ID) */
  entityId: string
  /** Unique connection ID (for multiple connections per entity) */
  connectionId: string
  /** SSE controller for sending messages */
  controller: ReadableStreamDefaultController
  /** Connection timestamp */
  connectedAt: Date
  /** Last message timestamp */
  lastMessageAt: Date
  /** Whether the controller is closed */
  closed: boolean
  /** Keepalive interval ID */
  keepaliveInterval?: ReturnType<typeof setInterval>
}

/** Counter for generating unique connection IDs */
let connectionCounter = 0

/**
 * Message stats interface
 */
export interface MessageStats {
  totalMessages: number
  messageCountByEntity: Map<string, number>
  lastMessageByEntity: Map<string, Date>
  averageLatency: number | null
  maxLatency: number | null
  minLatency: number | null
}

/**
 * StreamManager - manages SSE streams for workers and clients
 *
 * Deep module: Simple interface hides complexity of:
 * - Connection tracking
 * - Message routing
 * - Stream lifecycle management
 * - SSE protocol details
 * - Streaming token delivery
 * - Client disconnect detection
 * - Message counting and latency tracking
 */
export class StreamManager {
  // Map of connectionId -> subscription (supports multiple connections per entity)
  private subscriptions = new Map<string, StreamSubscription>()
  // Map of entityKey -> Set<connectionId> (for broadcast to all connections)
  private entityConnections = new Map<string, Set<string>>()
  private messageQueues = new Map<string, Array<WorkerCommand | ClientEvent>>()
  // Message tracking
  private messageCountByEntity = new Map<string, number>()
  private lastMessageByEntity = new Map<string, Date>()
  private latencies: number[] = []
  private totalMessages = 0

  /**
   * Subscribe to a stream (creates SSE connection)
   * Supports multiple simultaneous connections per entity (client/worker).
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   * @returns ReadableStream for SSE response
   *
   * @deprecated Worker SSE subscriptions are legacy. Workers now use HTTP polling.
   * Client subscriptions remain supported.
   */
  subscribe(type: 'worker' | 'client', entityId: string): ReadableStream<Uint8Array> {
    const entityKey = `${type}:${entityId}`
    const connectionId = `${entityKey}:${++connectionCounter}`

    // Create SSE stream
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        // Store subscription
        const subscription: StreamSubscription = {
          type,
          entityId,
          connectionId,
          controller,
          connectedAt: new Date(),
          lastMessageAt: new Date(),
          closed: false,
        }

        // Send periodic keepalive (every 30 seconds)
        subscription.keepaliveInterval = setInterval(() => {
          const sub = this.subscriptions.get(connectionId)
          if (sub && !sub.closed) {
            this.sendSSE(sub, {
              event: 'ping',
              data: JSON.stringify({ timestamp: new Date().toISOString() }),
            })
          } else {
            clearInterval(subscription.keepaliveInterval)
          }
        }, 30000)

        // Register this connection
        this.subscriptions.set(connectionId, subscription)

        // Track connection for this entity
        let connections = this.entityConnections.get(entityKey)
        if (!connections) {
          connections = new Set()
          this.entityConnections.set(entityKey, connections)
        }
        connections.add(connectionId)

        console.log(
          `[StreamManager] New connection ${connectionId} (entity has ${connections.size} total)`
        )

        // Send connection confirmation
        this.sendSSE(subscription, {
          event: 'connected',
          data: JSON.stringify({
            type,
            entityId,
            connectionId,
            timestamp: new Date().toISOString(),
          }),
        })

        // Send any queued messages
        const queue = this.messageQueues.get(entityKey)
        if (queue && queue.length > 0) {
          for (const message of queue) {
            this.sendSSE(subscription, {
              event: message.type,
              data: JSON.stringify(message),
            })
          }
          this.messageQueues.delete(entityKey)
        }
      },
      cancel: () => {
        // Clean up this specific connection when client disconnects
        this.unsubscribeConnection(connectionId)
      },
    })

    return stream
  }

  /**
   * Publish a message to all connections for an entity
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   * @param message - Message to send
   * @returns true if delivered to at least one connection, false if queued
   *
   * @deprecated Worker message publishing is legacy. Workers now use HTTP polling.
   * Client message publishing remains supported.
   */
  publish(
    type: 'worker' | 'client',
    entityId: string,
    message: WorkerCommand | ClientEvent
  ): boolean {
    const entityKey = `${type}:${entityId}`
    const connections = this.entityConnections.get(entityKey)
    const startTime = Date.now()

    console.log(`[StreamManager] publish() called: ${entityKey}, event: ${message.type}`)

    if (!connections || connections.size === 0) {
      console.log(`[StreamManager] No connections for ${entityKey}, queueing message`)
      // Queue message for when they connect
      const queue = this.messageQueues.get(entityKey) ?? []
      queue.push(message)
      this.messageQueues.set(entityKey, queue)

      // Limit queue size to prevent memory issues
      if (queue.length > 100) {
        queue.shift() // Remove oldest message
      }

      return false
    }

    // Send to all connections for this entity
    let delivered = false
    for (const connectionId of connections) {
      const subscription = this.subscriptions.get(connectionId)
      if (subscription && !subscription.closed) {
        console.log(`[StreamManager] Sending SSE event: ${message.type} to ${connectionId}`)
        this.sendSSE(subscription, {
          event: message.type,
          data: JSON.stringify(message),
        })
        subscription.lastMessageAt = new Date()
        delivered = true
      }
    }

    // Track message stats
    if (delivered) {
      const endTime = Date.now()
      const latency = endTime - startTime

      this.totalMessages++
      this.messageCountByEntity.set(entityKey, (this.messageCountByEntity.get(entityKey) || 0) + 1)
      this.lastMessageByEntity.set(entityKey, new Date())

      // Track latency (keep last 1000 samples)
      this.latencies.push(latency)
      if (this.latencies.length > 1000) {
        this.latencies.shift()
      }
    }

    return delivered
  }

  /**
   * Unsubscribe a specific connection
   */
  private unsubscribeConnection(connectionId: string): void {
    const subscription = this.subscriptions.get(connectionId)

    if (subscription) {
      // Mark as closed first to prevent any further writes
      subscription.closed = true

      // Clear keepalive interval
      if (subscription.keepaliveInterval) {
        clearInterval(subscription.keepaliveInterval)
      }

      try {
        subscription.controller.close()
      } catch {
        // Controller might already be closed
      }

      this.subscriptions.delete(connectionId)

      // Remove from entity connections
      const entityKey = `${subscription.type}:${subscription.entityId}`
      const connections = this.entityConnections.get(entityKey)
      if (connections) {
        connections.delete(connectionId)
        if (connections.size === 0) {
          this.entityConnections.delete(entityKey)
        }
      }

      console.log(`[StreamManager] Connection ${connectionId} closed`)
    }
  }

  /**
   * Unsubscribe all connections for an entity (cleanup)
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   */
  unsubscribe(type: 'worker' | 'client', entityId: string): void {
    const entityKey = `${type}:${entityId}`
    const connections = this.entityConnections.get(entityKey)

    if (connections) {
      for (const connectionId of connections) {
        this.unsubscribeConnection(connectionId)
      }
    }
  }

  /**
   * Get active subscription count
   */
  getSubscriptionCount(): number {
    return this.subscriptions.size
  }

  /**
   * Get list of connected entities (deduplicated)
   */
  getConnectedEntities(): Array<{
    type: 'worker' | 'client'
    id: string
    connectedAt: Date
  }> {
    const entities: Array<{ type: 'worker' | 'client'; id: string; connectedAt: Date }> = []

    for (const [entityKey, connections] of this.entityConnections) {
      // Get the earliest connection time for this entity
      let earliestConnection: Date | null = null
      for (const connectionId of connections) {
        const sub = this.subscriptions.get(connectionId)
        if (sub && (!earliestConnection || sub.connectedAt < earliestConnection)) {
          earliestConnection = sub.connectedAt
        }
      }

      if (earliestConnection) {
        const [type, id] = entityKey.split(':') as ['worker' | 'client', string]
        entities.push({ type, id, connectedAt: earliestConnection })
      }
    }

    return entities
  }

  /**
   * Check if an entity has any active connections
   */
  isConnected(type: 'worker' | 'client', entityId: string): boolean {
    const entityKey = `${type}:${entityId}`
    const connections = this.entityConnections.get(entityKey)
    return connections !== undefined && connections.size > 0
  }

  /**
   * Get message statistics
   */
  getMessageStats(): MessageStats {
    let averageLatency: number | null = null
    let maxLatency: number | null = null
    let minLatency: number | null = null

    if (this.latencies.length > 0) {
      const sum = this.latencies.reduce((a, b) => a + b, 0)
      averageLatency = sum / this.latencies.length
      maxLatency = Math.max(...this.latencies)
      minLatency = Math.min(...this.latencies)
    }

    return {
      totalMessages: this.totalMessages,
      messageCountByEntity: this.messageCountByEntity,
      lastMessageByEntity: this.lastMessageByEntity,
      averageLatency,
      maxLatency,
      minLatency,
    }
  }

  /**
   * Stream LLM response chunks to clients as they arrive
   * Broadcasts to all connections for the client.
   *
   * @param clientId - Client ID to stream to
   * @param threadId - Thread ID for context
   * @param streamIterator - AsyncIterable from Claude streaming API
   * @returns Promise that resolves when streaming completes
   */
  async streamToClients(
    clientId: string,
    threadId: string,
    streamIterator: AsyncIterable<{
      type: string
      delta?: { type: string; text?: string }
    }>
  ): Promise<void> {
    const entityKey = `client:${clientId}`

    if (!this.isConnected('client', clientId)) {
      // Client not connected, skip streaming
      return
    }

    // Helper to broadcast to all connections
    const broadcast = (event: string, data: object) => {
      const connections = this.entityConnections.get(entityKey)
      if (!connections) return

      for (const connectionId of connections) {
        const subscription = this.subscriptions.get(connectionId)
        if (subscription && !subscription.closed) {
          this.sendSSE(subscription, {
            event,
            data: JSON.stringify(data),
          })
        }
      }
    }

    // Send streaming start event
    broadcast('assistant.streaming.start', {
      type: 'assistant.streaming.start',
      threadId,
    })

    try {
      // Stream deltas
      for await (const chunk of streamIterator) {
        if (!this.isConnected('client', clientId)) {
          // Client disconnected during streaming
          break
        }

        if (chunk.type === 'content_block_delta' && chunk.delta?.type === 'text_delta') {
          broadcast('assistant.streaming.delta', {
            type: 'assistant.streaming.delta',
            threadId,
            delta: chunk.delta.text || '',
          })
        }
      }

      // Send streaming end event
      if (this.isConnected('client', clientId)) {
        broadcast('assistant.streaming.end', {
          type: 'assistant.streaming.end',
          threadId,
        })
      }
    } catch (error) {
      // Handle streaming errors
      if (this.isConnected('client', clientId)) {
        broadcast('assistant.streaming.end', {
          type: 'assistant.streaming.end',
          threadId,
          error: error instanceof Error ? error.message : 'Streaming error',
        })
      }
      throw error
    }
  }

  /**
   * Stream tool progress updates to clients
   * Broadcasts to all connections for the client.
   *
   * @param clientId - Client ID to stream to
   * @param callId - Tool call ID
   * @param progress - Progress percentage (0-100)
   * @param message - Optional progress message
   */
  streamToolProgress(clientId: string, callId: string, progress: number, message?: string): void {
    if (!this.isConnected('client', clientId)) {
      // Client not connected, skip
      return
    }

    this.publish('client', clientId, {
      type: 'tool.progress',
      callId,
      progress: Math.min(100, Math.max(0, progress)), // Clamp 0-100
      message,
    })
  }

  /**
   * Send SSE formatted message to subscription
   * (Internal helper - complexity hidden from interface)
   */
  private sendSSE(subscription: StreamSubscription, message: SSEMessage): void {
    // Don't attempt to write to closed controller
    if (subscription.closed) {
      return
    }

    const encoder = new TextEncoder()
    let sseData = ''

    if (message.id) {
      sseData += `id: ${message.id}\n`
    }

    if (message.event) {
      sseData += `event: ${message.event}\n`
    }

    if (message.retry) {
      sseData += `retry: ${message.retry}\n`
    }

    // Split data by lines for SSE format
    const lines = message.data.split('\n')
    for (const line of lines) {
      sseData += `data: ${line}\n`
    }

    sseData += '\n' // End of message

    try {
      subscription.controller.enqueue(encoder.encode(sseData))
    } catch {
      // Controller was closed externally (e.g., by Bun timeout)
      subscription.closed = true
    }
  }
}
