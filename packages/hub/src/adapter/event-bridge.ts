/**
 * Event bridge - Forwards OpenCode events to Remy clients via SSE
 *
 * Maps OpenCode event types to Remy client event types:
 * - message.updated → message
 * - tool.execute.before → tool.calling
 * - tool.execute.after → tool.result
 * - session.idle → thread.completed
 */

import type { StreamManager } from "../streams/index.js";
import type { Message } from "@remy/core";

/**
 * OpenCode event base structure
 */
interface OpencodeEvent {
  type: string;
  properties: Record<string, any>;
  timestamp?: string;
}

/**
 * Map OpenCode message to Remy message format
 */
function mapOpencodeMessage(properties: any): Message {
  // Extract text from parts
  const textParts = (properties.parts || []).filter(
    (p: any) => p.type === "text" && p.text,
  );
  const content = textParts.map((p: any) => p.text).join("\n");

  return {
    id: properties.id || properties.messageId || `msg-${Date.now()}`,
    threadId: properties.threadId || "",
    role: properties.role || "assistant",
    content: content || "",
    createdAt: properties.createdAt
      ? new Date(properties.createdAt)
      : new Date(),
  };
}

/**
 * Bridge OpenCode events to Remy client streams
 *
 * Subscribes to OpenCode event stream and publishes mapped events
 * to all connected clients.
 *
 * @param eventStream - AsyncIterable of OpenCode events
 * @param streamManager - StreamManager for publishing to clients
 * @param threadId - Thread ID for context
 * @returns Cleanup function to stop bridging
 */
export function bridgeEvents(
  eventStream: AsyncIterable<OpencodeEvent>,
  streamManager: StreamManager,
  threadId: string,
): () => void {
  let stopped = false;

  const bridge = async () => {
    try {
      for await (const event of eventStream) {
        if (stopped) break;

        // Get all connected clients
        const clients = streamManager
          .getConnectedEntities()
          .filter((e) => e.type === "client");

        // Map OpenCode events to Remy client events
        switch (event.type) {
          case "message.updated": {
            // New or updated message from assistant
            const message = mapOpencodeMessage(event.properties);
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "message",
                message: { ...message, threadId },
              });
            }
            break;
          }

          case "tool.execute.before": {
            // Tool execution starting
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "tool.calling",
                callId:
                  event.properties.callId || event.properties.id || "unknown",
                tool:
                  event.properties.tool || event.properties.name || "unknown",
              });
            }
            break;
          }

          case "tool.execute.after": {
            // Tool execution completed
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "tool.result",
                callId:
                  event.properties.callId || event.properties.id || "unknown",
                result: event.properties.result,
                error: event.properties.error,
              });
            }
            break;
          }

          case "session.idle": {
            // Session is idle (conversation turn complete)
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "thread.completed",
                threadId,
              });
            }
            break;
          }

          case "session.streaming.delta": {
            // Streaming content delta
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "assistant.streaming.delta",
                threadId,
                delta: event.properties.delta || event.properties.text || "",
              });
            }
            break;
          }

          case "session.streaming.start": {
            // Streaming started
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "assistant.streaming.start",
                threadId,
              });
            }
            break;
          }

          case "session.streaming.end": {
            // Streaming ended
            for (const client of clients) {
              streamManager.publish("client", client.id, {
                type: "assistant.streaming.end",
                threadId,
              });
            }
            break;
          }

          default:
            // Unknown event type - log for debugging
            console.log(
              `[EventBridge] Unknown OpenCode event: ${event.type}`,
              event.properties,
            );
        }
      }
    } catch (error) {
      console.error("[EventBridge] Error in event stream:", error);
    }
  };

  // Start bridging in background
  bridge().catch((error) => {
    console.error("[EventBridge] Fatal error in event bridge:", error);
  });

  // Return cleanup function
  return () => {
    stopped = true;
  };
}

/**
 * Bridge events for a specific client (filtered)
 *
 * Only publishes events to a single client instead of all clients.
 *
 * @param eventStream - AsyncIterable of OpenCode events
 * @param streamManager - StreamManager for publishing
 * @param threadId - Thread ID for context
 * @param clientId - Specific client ID to publish to
 * @returns Cleanup function
 */
export function bridgeEventsForClient(
  eventStream: AsyncIterable<OpencodeEvent>,
  streamManager: StreamManager,
  threadId: string,
  clientId: string,
): () => void {
  let stopped = false;

  const bridge = async () => {
    try {
      for await (const event of eventStream) {
        if (stopped) break;

        // Check if client is still connected
        if (!streamManager.isConnected("client", clientId)) {
          stopped = true;
          break;
        }

        // Map and publish event to specific client
        switch (event.type) {
          case "message.updated": {
            const message = mapOpencodeMessage(event.properties);
            streamManager.publish("client", clientId, {
              type: "message",
              message: { ...message, threadId },
            });
            break;
          }

          case "tool.execute.before": {
            streamManager.publish("client", clientId, {
              type: "tool.calling",
              callId:
                event.properties.callId || event.properties.id || "unknown",
              tool: event.properties.tool || event.properties.name || "unknown",
            });
            break;
          }

          case "tool.execute.after": {
            streamManager.publish("client", clientId, {
              type: "tool.result",
              callId:
                event.properties.callId || event.properties.id || "unknown",
              result: event.properties.result,
              error: event.properties.error,
            });
            break;
          }

          case "session.idle": {
            streamManager.publish("client", clientId, {
              type: "thread.completed",
              threadId,
            });
            break;
          }

          case "session.streaming.delta": {
            streamManager.publish("client", clientId, {
              type: "assistant.streaming.delta",
              threadId,
              delta: event.properties.delta || event.properties.text || "",
            });
            break;
          }

          case "session.streaming.start": {
            streamManager.publish("client", clientId, {
              type: "assistant.streaming.start",
              threadId,
            });
            break;
          }

          case "session.streaming.end": {
            streamManager.publish("client", clientId, {
              type: "assistant.streaming.end",
              threadId,
            });
            break;
          }
        }
      }
    } catch (error) {
      console.error(
        `[EventBridge] Error in client ${clientId} event stream:`,
        error,
      );
    }
  };

  bridge().catch((error) => {
    console.error(`[EventBridge] Fatal error for client ${clientId}:`, error);
  });

  return () => {
    stopped = true;
  };
}
