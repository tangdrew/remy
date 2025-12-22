/**
 * Hub Connection Hook
 *
 * Manages SSE connection to hub and sends commands via fetch
 */

import type { ClientCommand, ClientEvent } from "@remy/core/protocol";
import { EventSource as EventSourcePolyfill } from "eventsource";
import { useCallback, useEffect, useRef } from "react";
import {
  addApproval,
  addMessage,
  setConnectionError,
  setConnectionState,
  setError,
  setStreaming,
  setWorkers,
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
   */
  const handleEvent = useCallback((event: ClientEvent) => {
    switch (event.type) {
      case "message":
        addMessage(event.message);
        break;

      case "tool.calling":
        setStreaming(true);
        break;

      case "tool.result":
        // Tool completed, could update UI
        break;

      case "approval.requested":
        addApproval(event.approval);
        break;

      case "thread.completed":
        setStreaming(false);
        break;

      case "worker.status":
        setWorkers(event.workers);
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
    };

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as ClientEvent;
        handleEvent(data);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Failed to parse event";
        setConnectionError(`Parse error: ${errorMessage}`);
      }
    };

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
        const response = await fetch(
          `${options.hubUrl}/clients/${options.clientId}/commands`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${options.clientSecret}`,
            },
            body: JSON.stringify(command),
          },
        );

        if (!response.ok) {
          const errorMessage = `Failed to send command: ${response.statusText}`;
          setError(errorMessage);
          throw new Error(errorMessage);
        }

        return response.json();
      } catch (error) {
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
