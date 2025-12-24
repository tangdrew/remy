/**
 * Hub Connection Hook
 *
 * Manages SSE connection to hub and sends commands via fetch.
 * Data sync now handled by LiveStore - this hook only manages streaming and UI state.
 */

import type { ClientCommand, ClientEvent } from "@remy/core/protocol";
import { EventSource as EventSourcePolyfill } from "eventsource";
import { useCallback, useEffect, useRef } from "react";
import {
  setConnectionError,
  setConnectionState,
  setError,
  setFocusedPanel,
  setStreaming,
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
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const reconnectAttempts = useRef(0);
  const maxReconnectDelay = 30000;
  const initialReconnectDelay = 1000;

  /**
   * Handle incoming event from hub
   * Handles streaming and UI state events. Data sync now via LiveStore.
   */
  const handleEvent = useCallback((event: ClientEvent) => {
    console.log("[DEBUG] Received event from hub:", event.type);
    switch (event.type) {
      case "thread.created":
        // Data sync handled by LiveStore - no action needed
        break;

      case "message":
        // Data sync handled by LiveStore - no action needed
        break;

      case "approval.requested":
        // Data sync handled by LiveStore
        // But we still switch focus to approval panel for UX
        setFocusedPanel("approval");
        break;

      case "worker.status":
        // Data sync handled by LiveStore - no action needed
        break;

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
        // Streaming complete - final message will arrive via sync
        break;

      case "thread.completed":
        setStreaming(false);
        break;
    }
  }, []);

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

    eventSource.onopen = () => {
      setConnectionState("connected");
      setConnectionError(null);
      reconnectAttempts.current = 0;
      // Initial data sync handled by LiveStore - no REST fetch needed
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
  }, [options.hubUrl, options.clientId, options.clientSecret, handleEvent]);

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
            const body = (await response.json()) as { error?: string };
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
