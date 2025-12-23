/**
 * Hub Connection Hook
 *
 * Manages SSE connection to hub and sends commands via fetch.
 * Syncs data from SSE events to local LiveStore for reactive queries.
 */

import type { ClientCommand, ClientEvent } from "@remy/core/protocol";
import { useStore } from "@livestore/react";
import { events } from "@remy/hub/db";
import { EventSource as EventSourcePolyfill } from "eventsource";
import { useCallback, useEffect, useRef } from "react";
import {
  setConnectionError,
  setConnectionState,
  setError,
  setStreaming,
  setFocusedPanel,
} from "../store";

// Use polyfill for Node/Bun environments
const EventSourceImpl =
  typeof globalThis.EventSource !== "undefined"
    ? globalThis.EventSource
    : EventSourcePolyfill;

export interface ConnectionOptions {
  hubUrl: string;
  clientId: string;
  clientSecret: string;
}

/**
 * Connection hook for managing hub connection
 */
export function useConnection(options: ConnectionOptions) {
  const { store } = useStore();
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const reconnectAttempts = useRef(0);
  const maxReconnectDelay = 30000;
  const initialReconnectDelay = 1000;

  /**
   * Handle incoming event from hub
   * Commits data events to local LiveStore for reactive queries.
   */
  const handleEvent = useCallback(
    (event: ClientEvent) => {
      console.log("[DEBUG] Received event from hub:", event.type);
      switch (event.type) {
        case "thread.created": {
          // Sync thread to local LiveStore
          const thread = event.thread;
          store.commit(
            events.threadCreated({
              id: thread.id,
              title: thread.title ?? undefined,
              status: thread.status,
              source_type: thread.sourceType,
              source_id: thread.sourceId ?? undefined,
              created_at:
                thread.createdAt instanceof Date
                  ? thread.createdAt.toISOString()
                  : thread.createdAt,
              updated_at:
                thread.updatedAt instanceof Date
                  ? thread.updatedAt.toISOString()
                  : thread.updatedAt,
            }),
          );
          break;
        }

        case "message": {
          // Sync message to local LiveStore
          const message = event.message;
          store.commit(
            events.messageCreated({
              id: message.id,
              thread_id: message.threadId,
              role: message.role,
              content: message.content,
              created_at:
                message.createdAt instanceof Date
                  ? message.createdAt.toISOString()
                  : message.createdAt,
            }),
          );
          break;
        }

        case "approval.requested": {
          // Sync approval to local LiveStore
          const approval = event.approval;
          store.commit(
            events.approvalCreated({
              id: approval.id,
              thread_id: approval.threadId,
              call_id: approval.callId,
              tool: approval.tool,
              arguments: JSON.stringify(approval.arguments),
              summary: approval.summary ?? undefined,
              status: approval.status,
              decided_by: approval.decidedBy ?? undefined,
              decided_at: approval.decidedAt
                ? approval.decidedAt instanceof Date
                  ? approval.decidedAt.toISOString()
                  : approval.decidedAt
                : undefined,
              expires_at: approval.expiresAt
                ? approval.expiresAt instanceof Date
                  ? approval.expiresAt.toISOString()
                  : approval.expiresAt
                : undefined,
              created_at:
                approval.createdAt instanceof Date
                  ? approval.createdAt.toISOString()
                  : approval.createdAt,
            }),
          );
          // Switch focus to approval panel
          setFocusedPanel("approval");
          break;
        }

        case "worker.status": {
          // Sync worker statuses to local LiveStore
          for (const worker of event.workers) {
            if (worker.status === "online") {
              store.commit(
                events.workerRegistered({
                  id: worker.id,
                  name: worker.name ?? undefined,
                  secret_hash: worker.secretHash || "",
                  platform: worker.platform
                    ? JSON.stringify(worker.platform)
                    : undefined,
                  capabilities: worker.capabilities
                    ? JSON.stringify(worker.capabilities)
                    : undefined,
                  tools: worker.tools
                    ? JSON.stringify(worker.tools)
                    : undefined,
                  status: worker.status,
                  last_heartbeat: worker.lastHeartbeat
                    ? worker.lastHeartbeat instanceof Date
                      ? worker.lastHeartbeat.toISOString()
                      : worker.lastHeartbeat
                    : undefined,
                  created_at:
                    worker.createdAt instanceof Date
                      ? worker.createdAt.toISOString()
                      : worker.createdAt,
                }),
              );
            } else {
              store.commit(
                events.workerUpdated({
                  id: worker.id,
                  status: worker.status,
                  last_heartbeat: worker.lastHeartbeat
                    ? worker.lastHeartbeat instanceof Date
                      ? worker.lastHeartbeat.toISOString()
                      : worker.lastHeartbeat
                    : undefined,
                }),
              );
            }
          }
          break;
        }

        case "tool.calling":
          setStreaming(true);
          break;

        case "tool.result":
          // Tool completed, could update UI
          break;

        case "assistant.streaming.start":
          setStreaming(true);
          break;

        case "assistant.streaming.delta":
          // Could accumulate streaming content here for real-time display
          // For now, we just wait for the final message
          break;

        case "assistant.streaming.end":
          // Streaming complete - final message will arrive as 'message' event
          break;

        case "thread.completed":
          setStreaming(false);
          break;
      }
    },
    [store],
  );

  /**
   * Connect to hub
   */
  const connect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    setConnectionState("connecting");

    const url = new URL(`${options.hubUrl}/clients/${options.clientId}/events`);
    url.searchParams.set("auth", options.clientSecret);

    const eventSource = new EventSourceImpl(url.toString()) as EventSource;
    eventSourceRef.current = eventSource;

    eventSource.onopen = async () => {
      setConnectionState("connected");
      setConnectionError(null);
      reconnectAttempts.current = 0;

      // Fetch initial threads from hub and sync to local LiveStore
      try {
        const threadsUrl = `${options.hubUrl}/clients/${options.clientId}/threads`;
        const response = await fetch(threadsUrl, {
          headers: { Authorization: `Bearer ${options.clientSecret}` },
        });
        if (response.ok) {
          const data = (await response.json()) as {
            threads?: Array<Record<string, unknown>>;
          };
          const threads = data.threads || [];
          for (const thread of threads) {
            store.commit(
              events.threadCreated({
                id: thread.id as string,
                title: (thread.title as string) ?? undefined,
                status: thread.status as string,
                source_type: thread.sourceType as string,
                source_id: (thread.sourceId as string) ?? undefined,
                created_at: thread.createdAt as string,
                updated_at: thread.updatedAt as string,
              }),
            );
          }
          console.log(`[DEBUG] Synced ${threads.length} initial threads`);
        }
      } catch (error) {
        console.error("[DEBUG] Failed to fetch initial threads:", error);
      }
    };

    // Generic message handler for events without a specific type
    eventSource.onmessage = (event) => {
      try {
        console.log("[DEBUG] SSE onmessage (generic):", event.data);
        const data = JSON.parse(event.data) as ClientEvent;
        handleEvent(data);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Failed to parse event";
        setConnectionError(`Parse error: ${errorMessage}`);
      }
    };

    // Listen for specific named events
    // The hub sends events with `event: <type>` which requires addEventListener
    const eventTypes = [
      "connected",
      "ping",
      "message",
      "tool.calling",
      "tool.result",
      "approval.requested",
      "thread.created",
      "thread.completed",
      "worker.status",
      "assistant.streaming.start",
      "assistant.streaming.delta",
      "assistant.streaming.end",
    ];

    for (const eventType of eventTypes) {
      eventSource.addEventListener(eventType, ((event: MessageEvent) => {
        try {
          console.log(`[DEBUG] SSE event '${eventType}':`, event.data);
          const data = JSON.parse(event.data) as ClientEvent;
          handleEvent(data);
        } catch (error) {
          console.error(`[DEBUG] Error parsing ${eventType} event:`, error);
        }
      }) as EventListener);
    }

    eventSource.onerror = () => {
      eventSource.close();
      eventSourceRef.current = null;

      // Calculate backoff delay
      const delay = Math.min(
        initialReconnectDelay * 2 ** reconnectAttempts.current,
        maxReconnectDelay,
      );
      reconnectAttempts.current++;

      const attemptMsg =
        reconnectAttempts.current > 1
          ? ` (attempt ${reconnectAttempts.current})`
          : "";
      setConnectionError(`Connection lost. Reconnecting${attemptMsg}...`);
      setConnectionState("reconnecting");

      // Schedule reconnect
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, delay);
    };
  }, [
    options.hubUrl,
    options.clientId,
    options.clientSecret,
    handleEvent,
    store,
  ]);

  /**
   * Disconnect from hub
   */
  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    setConnectionState("disconnected");
  }, []);

  /**
   * Send command to hub
   */
  const send = useCallback(
    async (command: ClientCommand) => {
      try {
        console.log("[DEBUG] Sending command to hub:", command);
        const url = `${options.hubUrl}/clients/${options.clientId}/commands`;
        console.log("[DEBUG] Request URL:", url);

        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${options.clientSecret}`,
          },
          body: JSON.stringify(command),
        });

        console.log(
          "[DEBUG] Response status:",
          response.status,
          response.statusText,
        );

        if (!response.ok) {
          // Try to get more details from response body
          let errorDetails = response.statusText;
          try {
            const body = await response.json();
            if (body.error) {
              errorDetails = body.error;
            }
            console.log("[DEBUG] Error response body:", body);
          } catch {
            // Response body wasn't JSON, use statusText
          }
          const errorMessage = `Failed to send command: ${errorDetails}`;
          setError(errorMessage);
          throw new Error(errorMessage);
        }

        const result = await response.json();
        console.log("[DEBUG] Response data:", result);
        return result;
      } catch (error) {
        console.error("[DEBUG] Error sending command:", error);
        const errorMessage =
          error instanceof Error ? error.message : "Failed to send command";
        setError(errorMessage);
        throw error;
      }
    },
    [options.hubUrl, options.clientId, options.clientSecret],
  );

  // Connect on mount, disconnect on unmount
  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  return { send, disconnect, connect };
}
