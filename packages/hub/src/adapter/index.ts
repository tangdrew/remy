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
 * This will be provided by the @opencode-ai/sdk package
 */
export type CreateOpencodeClient = (config: {
  baseUrl: string;
}) => OpencodeClient;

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
 * @param createClient - Factory function for creating OpenCode client
 * @returns OpencodeAdapter instance
 */
export async function createOpencodeAdapter(
  db: Database,
  streamManager: StreamManager,
  config: OpencodeConfig,
  createClient: CreateOpencodeClient,
): Promise<OpencodeAdapter> {
  const fullConfig = createConfig(config);
  const client = createClient({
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
