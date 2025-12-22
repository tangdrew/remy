/**
 * StreamManager - SSE-based pub/sub for worker and client connections
 *
 * Manages Server-Sent Events streams for bidirectional communication:
 * - Workers receive commands via SSE
 * - Clients receive events via SSE
 * - Commands from workers/clients come via POST request bodies
 *
 * Design: Deep module with simple interface
 * - subscribe() - get SSE stream for an entity
 * - publish() - send message to an entity's stream
 * - unsubscribe() - clean up when connection closes
 */

import type { ClientEvent, WorkerCommand } from "@remy/core/protocol";

/**
 * SSE message format
 */
interface SSEMessage {
  id?: string;
  event?: string;
  data: string;
  retry?: number;
}

/**
 * Stream subscription - represents an active SSE connection
 */
interface StreamSubscription {
  /** Entity type (worker or client) */
  type: "worker" | "client";
  /** Unique subscription ID */
  id: string;
  /** SSE controller for sending messages */
  controller: ReadableStreamDefaultController;
  /** Connection timestamp */
  connectedAt: Date;
  /** Last message timestamp */
  lastMessageAt: Date;
  /** Whether the controller is closed */
  closed: boolean;
  /** Keepalive interval ID */
  keepaliveInterval?: ReturnType<typeof setInterval>;
}

/**
 * StreamManager - manages SSE streams for workers and clients
 *
 * Deep module: Simple interface (3 methods) hides complexity of:
 * - Connection tracking
 * - Message routing
 * - Stream lifecycle management
 * - SSE protocol details
 */
export class StreamManager {
  private subscriptions = new Map<string, StreamSubscription>();
  private messageQueues = new Map<string, Array<WorkerCommand | ClientEvent>>();

  /**
   * Subscribe to a stream (creates SSE connection)
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   * @returns ReadableStream for SSE response
   */
  subscribe(
    type: "worker" | "client",
    entityId: string,
  ): ReadableStream<Uint8Array> {
    const subscriptionId = `${type}:${entityId}`;

    // Clean up any existing subscription
    this.unsubscribe(type, entityId);

    // Create SSE stream
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        // Store subscription
        const subscription: StreamSubscription = {
          type,
          id: subscriptionId,
          controller,
          connectedAt: new Date(),
          lastMessageAt: new Date(),
          closed: false,
        };

        // Send periodic keepalive (every 30 seconds)
        subscription.keepaliveInterval = setInterval(() => {
          const sub = this.subscriptions.get(subscriptionId);
          if (sub && !sub.closed) {
            this.sendSSE(sub, {
              event: "ping",
              data: JSON.stringify({ timestamp: new Date().toISOString() }),
            });
          } else {
            clearInterval(subscription.keepaliveInterval);
          }
        }, 30000);

        this.subscriptions.set(subscriptionId, subscription);

        // Send connection confirmation
        this.sendSSE(subscription, {
          event: "connected",
          data: JSON.stringify({
            type,
            entityId,
            timestamp: new Date().toISOString(),
          }),
        });

        // Send any queued messages
        const queue = this.messageQueues.get(subscriptionId);
        if (queue && queue.length > 0) {
          for (const message of queue) {
            this.sendSSE(subscription, {
              event: message.type,
              data: JSON.stringify(message),
            });
          }
          this.messageQueues.delete(subscriptionId);
        }
      },
      cancel: () => {
        // Clean up when client disconnects
        this.unsubscribe(type, entityId);
      },
    });

    return stream;
  }

  /**
   * Publish a message to an entity's stream
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   * @param message - Message to send
   * @returns true if delivered, false if queued
   */
  publish(
    type: "worker" | "client",
    entityId: string,
    message: WorkerCommand | ClientEvent,
  ): boolean {
    const subscriptionId = `${type}:${entityId}`;
    const subscription = this.subscriptions.get(subscriptionId);

    if (!subscription) {
      // Queue message for when they connect
      const queue = this.messageQueues.get(subscriptionId) ?? [];
      queue.push(message);
      this.messageQueues.set(subscriptionId, queue);

      // Limit queue size to prevent memory issues
      if (queue.length > 100) {
        queue.shift(); // Remove oldest message
      }

      return false;
    }

    // Send message via SSE
    if (subscription.closed) {
      // Connection was closed, queue instead
      const queue = this.messageQueues.get(subscriptionId) ?? [];
      queue.push(message);
      this.messageQueues.set(subscriptionId, queue);
      return false;
    }

    this.sendSSE(subscription, {
      event: message.type,
      data: JSON.stringify(message),
    });

    subscription.lastMessageAt = new Date();
    return true;
  }

  /**
   * Unsubscribe from a stream (cleanup on disconnect)
   *
   * @param type - 'worker' or 'client'
   * @param entityId - Worker ID or Client ID
   */
  unsubscribe(type: "worker" | "client", entityId: string): void {
    const subscriptionId = `${type}:${entityId}`;
    const subscription = this.subscriptions.get(subscriptionId);

    if (subscription) {
      // Mark as closed first to prevent any further writes
      subscription.closed = true;

      // Clear keepalive interval
      if (subscription.keepaliveInterval) {
        clearInterval(subscription.keepaliveInterval);
      }

      try {
        subscription.controller.close();
      } catch {
        // Controller might already be closed
      }
      this.subscriptions.delete(subscriptionId);
    }
  }

  /**
   * Get active subscription count
   */
  getSubscriptionCount(): number {
    return this.subscriptions.size;
  }

  /**
   * Get list of connected entities
   */
  getConnectedEntities(): Array<{
    type: "worker" | "client";
    id: string;
    connectedAt: Date;
  }> {
    return Array.from(this.subscriptions.values()).map((sub) => {
      const [type, id] = sub.id.split(":") as ["worker" | "client", string];
      return { type, id, connectedAt: sub.connectedAt };
    });
  }

  /**
   * Check if an entity is connected
   */
  isConnected(type: "worker" | "client", entityId: string): boolean {
    return this.subscriptions.has(`${type}:${entityId}`);
  }

  /**
   * Send SSE formatted message to subscription
   * (Internal helper - complexity hidden from interface)
   */
  private sendSSE(subscription: StreamSubscription, message: SSEMessage): void {
    // Don't attempt to write to closed controller
    if (subscription.closed) {
      return;
    }

    const encoder = new TextEncoder();
    let sseData = "";

    if (message.id) {
      sseData += `id: ${message.id}\n`;
    }

    if (message.event) {
      sseData += `event: ${message.event}\n`;
    }

    if (message.retry) {
      sseData += `retry: ${message.retry}\n`;
    }

    // Split data by lines for SSE format
    const lines = message.data.split("\n");
    for (const line of lines) {
      sseData += `data: ${line}\n`;
    }

    sseData += "\n"; // End of message

    try {
      subscription.controller.enqueue(encoder.encode(sseData));
    } catch {
      // Controller was closed externally (e.g., by Bun timeout)
      subscription.closed = true;
    }
  }
}
