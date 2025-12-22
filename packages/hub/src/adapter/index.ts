/**
 * OpenCode Adapter - Bridge between OpenCode SDK and Remy systems
 *
 * Provides a high-level interface for:
 * - Running conversations via OpenCode backend
 * - Syncing OpenCode sessions to PGlite threads
 * - Forwarding OpenCode events to clients via SSE
 */

import type { Database } from "../db/client.js";
import type { StreamManager } from "../streams/index.js";
import type { OpencodeConfig } from "./config.js";
import { createConfig } from "./config.js";
import {
  getSessionForThread,
  linkSessionToThread,
  syncMessage,
} from "./session-sync.js";
import { bridgeEvents, bridgeEventsForClient } from "./event-bridge.js";

/**
 * OpenCode client interface (minimal subset we need)
 * This matches the @opencode-ai/sdk Client interface
 */
export interface OpencodeClient {
  session: {
    create(params: { body: { title?: string } }): Promise<{ id: string }>;
    prompt(params: {
      path: { id: string };
      body: { parts: Array<{ type: string; text: string }> };
    }): Promise<any>;
    abort(params: { path: { id: string } }): Promise<void>;
    list(): Promise<Array<{ id: string; title?: string }>>;
  };
  event: {
    subscribe(): Promise<AsyncIterable<any>>;
  };
}

/**
 * Factory function type for creating OpenCode clients
 * This will be provided by the @opencode-ai/sdk package or our built-in client
 */
export type CreateOpencodeClient = (config: {
  baseUrl: string;
}) => OpencodeClient;

/**
 * Create a simple HTTP-based OpenCode client
 * This is a fallback when @opencode-ai/sdk is not available
 */
export function createSimpleOpencodeClient(config: {
  baseUrl: string;
}): OpencodeClient {
  const baseUrl = config.baseUrl.replace(/\/$/, "");

  return {
    session: {
      async create(params) {
        const response = await fetch(`${baseUrl}/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(params.body),
        });
        if (!response.ok) {
          throw new Error(`Failed to create session: ${response.statusText}`);
        }
        return response.json();
      },

      async prompt(params) {
        const response = await fetch(
          `${baseUrl}/session/${params.path.id}/message`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(params.body),
          },
        );
        if (!response.ok) {
          throw new Error(`Failed to send prompt: ${response.statusText}`);
        }
        return response.json();
      },

      async abort(params) {
        const response = await fetch(
          `${baseUrl}/session/${params.path.id}/abort`,
          {
            method: "POST",
          },
        );
        if (!response.ok) {
          throw new Error(`Failed to abort session: ${response.statusText}`);
        }
      },

      async list() {
        const response = await fetch(`${baseUrl}/session`);
        if (!response.ok) {
          throw new Error(`Failed to list sessions: ${response.statusText}`);
        }
        return response.json();
      },
    },

    event: {
      async subscribe() {
        // Return an async iterable that reads from SSE endpoint
        const response = await fetch(`${baseUrl}/event`, {
          headers: { Accept: "text/event-stream" },
        });
        if (!response.ok || !response.body) {
          throw new Error(
            `Failed to subscribe to events: ${response.statusText}`,
          );
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        return {
          async *[Symbol.asyncIterator]() {
            let buffer = "";
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                if (line.startsWith("data: ")) {
                  try {
                    const data = JSON.parse(line.slice(6));
                    yield data;
                  } catch {
                    // Ignore malformed JSON
                  }
                }
              }
            }
          },
        };
      },
    },
  };
}

/**
 * OpenCode adapter interface
 */
export interface OpencodeAdapter {
  /** Underlying OpenCode client */
  client: OpencodeClient;

  /** Run a new conversation turn (send user message, get assistant response) */
  runConversation(threadId: string, userMessage: string): Promise<string>;

  /** Continue an existing conversation */
  continueConversation(threadId: string): Promise<string>;

  /** Cancel a running conversation */
  cancelConversation(threadId: string): Promise<void>;

  /** Get or create OpenCode session for a thread */
  getOrCreateSession(threadId: string): Promise<string>;
}

/**
 * Create an OpenCode adapter instance
 *
 * @param db - Database instance for storing session mappings
 * @param streamManager - StreamManager for publishing events to clients
 * @param config - OpenCode configuration
 * @param createClient - Optional factory function for creating OpenCode client (defaults to built-in HTTP client)
 * @returns OpencodeAdapter instance
 */
export async function createOpencodeAdapter(
  db: Database,
  streamManager: StreamManager,
  config: OpencodeConfig,
  createClient?: CreateOpencodeClient,
): Promise<OpencodeAdapter> {
  const fullConfig = createConfig(config);
  const clientFactory = createClient || createSimpleOpencodeClient;
  const client = clientFactory({
    baseUrl: fullConfig.baseUrl,
  });

  // Helper function to get or create session
  const getOrCreateSession = async (threadId: string): Promise<string> => {
    // Check if session already exists
    let sessionId = await getSessionForThread(db, threadId);

    if (!sessionId) {
      // Create new OpenCode session
      const session = await client.session.create({
        body: { title: threadId },
      });
      sessionId = session.id;

      // Link to thread
      await linkSessionToThread(db, threadId, sessionId);

      if (fullConfig.verbose) {
        console.log(
          `[OpencodeAdapter] Created session ${sessionId} for thread ${threadId}`,
        );
      }
    }

    return sessionId;
  };

  return {
    client,

    async getOrCreateSession(threadId: string): Promise<string> {
      return getOrCreateSession(threadId);
    },

    async runConversation(
      threadId: string,
      userMessage: string,
    ): Promise<string> {
      // Get or create OpenCode session
      const sessionId = await getOrCreateSession(threadId);

      // Subscribe to events for real-time updates
      const eventStream = await client.event.subscribe();
      const stopBridging = bridgeEvents(eventStream, streamManager, threadId);

      try {
        // Send user message and get response
        const result = await client.session.prompt({
          path: { id: sessionId },
          body: {
            parts: [{ type: "text", text: userMessage }],
          },
        });

        // Sync result to database
        await syncMessage(db, threadId, result);

        // Extract assistant response text
        const textPart = result.parts?.find((p: any) => p.type === "text");
        const responseText = textPart?.text || "";

        if (fullConfig.verbose) {
          console.log(
            `[OpencodeAdapter] Conversation completed for thread ${threadId}`,
          );
        }

        return responseText;
      } catch (error) {
        console.error(
          `[OpencodeAdapter] Error in runConversation for thread ${threadId}:`,
          error,
        );
        throw error;
      } finally {
        // Clean up event bridging
        stopBridging();
      }
    },

    async continueConversation(threadId: string): Promise<string> {
      // Get existing session
      const sessionId = await getSessionForThread(db, threadId);

      if (!sessionId) {
        throw new Error(
          `No OpenCode session found for thread ${threadId}. Create one first with runConversation().`,
        );
      }

      // Subscribe to events
      const eventStream = await client.event.subscribe();
      const stopBridging = bridgeEvents(eventStream, streamManager, threadId);

      try {
        // Continue the conversation (send empty prompt to continue)
        const result = await client.session.prompt({
          path: { id: sessionId },
          body: { parts: [] },
        });

        // Sync result
        await syncMessage(db, threadId, result);

        // Extract response
        const textPart = result.parts?.find((p: any) => p.type === "text");
        return textPart?.text || "";
      } finally {
        stopBridging();
      }
    },

    async cancelConversation(threadId: string): Promise<void> {
      const sessionId = await getSessionForThread(db, threadId);

      if (sessionId) {
        try {
          await client.session.abort({ path: { id: sessionId } });

          if (fullConfig.verbose) {
            console.log(
              `[OpencodeAdapter] Cancelled conversation for thread ${threadId}`,
            );
          }
        } catch (error) {
          console.error(
            `[OpencodeAdapter] Error cancelling conversation:`,
            error,
          );
          throw error;
        }
      }
    },
  };
}

/**
 * Export all adapter components
 */
export type { OpencodeConfig } from "./config.js";
export { createConfig, DEFAULT_CONFIG } from "./config.js";
export {
  getSessionForThread,
  getThreadForSession,
  linkSessionToThread,
  syncMessage,
  syncMessages,
  unlinkSession,
} from "./session-sync.js";
export { bridgeEvents, bridgeEventsForClient } from "./event-bridge.js";
