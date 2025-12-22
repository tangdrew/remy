/**
 * Remy Hub HTTP Server
 *
 * Provides SSE endpoints for worker/client connections:
 * - GET /health - Health check
 * - GET /workers/:workerId/commands - Worker SSE stream (receives commands)
 * - GET /clients/:clientId/events - Client SSE stream (receives events)
 * - POST /workers/:workerId/events - Worker sends events to hub
 * - POST /clients/:clientId/commands - Client sends commands to hub
 *
 * Design: Deep module
 * - Simple interface: createServer(options)
 * - Hides: routing, SSE details, connection management, error handling
 */

import type { ClientCommand, WorkerEvent } from "@remy/core/protocol";
import { Hono } from "hono";
import type { Database } from "./db/client";
import {
  createMessage,
  createThread,
  getThread,
  getThreadsBySource,
  listMessages,
} from "./db/queries";
import { StreamManager } from "./streams";
import { ApprovalManager } from "./approval/manager";
import { validateWorkerSecret } from "./registry/workers";
import {
  subscribeToThread,
  unsubscribeFromThread,
  getClientsForThread,
} from "./registry/clients";
import { updateThreadStatus, cancelThreadToolCalls } from "./db/queries";
import { createOpencodeAdapter, type OpencodeAdapter } from "./adapter";
import { createRemyMcpServer } from "./mcp";

export interface ServerOptions {
  /** Database instance */
  db: Database;
  /** Port to listen on (default: 3000) */
  port?: number;
  /** Hostname to bind to (default: 'localhost') */
  hostname?: string;
  /** Enable verbose logging */
  verbose?: boolean;
  /** OpenCode backend URL (default: http://localhost:4096) */
  opencodeUrl?: string;
  /** Factory function for creating OpenCode client */
  createOpencodeClient?: (config: { baseUrl: string }) => any;
}

export interface Server {
  /** Server port */
  port: number;
  /** Server hostname */
  hostname: string;
  /** Stop the server */
  stop: () => Promise<void>;
  /** Get stream manager */
  streams: StreamManager;
  /** Get OpenCode adapter */
  adapter?: OpencodeAdapter;
  /** Get approval manager */
  approvalManager: ApprovalManager;
  /** Underlying Bun server */
  server: ReturnType<typeof Bun.serve>;
}

/**
 * Create and start the Remy Hub HTTP server
 *
 * Deep module: Simple interface, hides all routing and SSE complexity
 */
export async function createServer(options: ServerOptions): Promise<Server> {
  const {
    db,
    port = 3000,
    hostname = "localhost",
    verbose = false,
    opencodeUrl = process.env.OPENCODE_URL || "http://localhost:4096",
    createOpencodeClient,
  } = options;

  const streams = new StreamManager();
  const approvalManager = new ApprovalManager(streams);

  // Create OpenCode adapter if URL is provided
  let adapter: OpencodeAdapter | undefined;
  if (opencodeUrl) {
    try {
      adapter = await createOpencodeAdapter(
        db,
        streams,
        { baseUrl: opencodeUrl, verbose },
        createOpencodeClient, // Uses built-in HTTP client if not provided
      );
      if (verbose) {
        console.log(`[server] OpenCode adapter created for ${opencodeUrl}`);
      }
    } catch (error) {
      console.warn(
        `[server] Failed to create OpenCode adapter: ${error}. LLM processing disabled.`,
      );
    }
  }

  // Create MCP server for OpenCode integration
  if (adapter) {
    const mcpServer = await createRemyMcpServer({
      db,
      streamManager: streams,
      approvalManager,
    });
    // TODO: Wire MCP server transport to OpenCode
    // This will be connected via stdio or other transport mechanism
  }

  const log = (message: string, ...args: unknown[]) => {
    if (verbose) {
      console.log(`[server] ${message}`, ...args);
    }
  };

  // Create Hono app
  const app = new Hono();

  // Logging middleware
  app.use("*", async (c, next) => {
    log(`${c.req.method} ${c.req.path}`);
    await next();
  });

  // ============================================================
  // Health Check
  // ============================================================
  app.get("/health", (c) => {
    return c.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      connections: streams.getSubscriptionCount(),
    });
  });

  // ============================================================
  // Worker SSE Connection (GET /workers/:id/commands)
  // ============================================================
  app.get("/workers/:workerId/commands", (c) => {
    const workerId = c.req.param("workerId");
    if (!workerId) {
      return c.text("Missing worker ID", 400);
    }

    log(`Worker connecting: ${workerId}`);

    const stream = streams.subscribe("worker", workerId);

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  });

  // ============================================================
  // Client SSE Connection (GET /clients/:id/events)
  // ============================================================
  app.get("/clients/:clientId/events", (c) => {
    const clientId = c.req.param("clientId");
    if (!clientId) {
      return c.text("Missing client ID", 400);
    }

    log(`Client connecting: ${clientId}`);

    const stream = streams.subscribe("client", clientId);

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  });

  // ============================================================
  // Worker Events (Worker → Hub) POST /workers/:id/events
  // ============================================================
  app.post("/workers/:workerId/events", async (c) => {
    const workerId = c.req.param("workerId");
    if (!workerId) {
      return c.text("Missing worker ID", 400);
    }

    try {
      const event = (await c.req.json()) as WorkerEvent;
      log(`Worker event: ${workerId} -> ${event.type}`);

      // Handle worker events
      await handleWorkerEvent(db, streams, adapter, workerId, event);

      return c.json({ success: true });
    } catch (error) {
      log(`Error handling worker event: ${error}`);
      return c.json(
        { error: error instanceof Error ? error.message : "Unknown error" },
        500,
      );
    }
  });

  // ============================================================
  // Client Commands (Client → Hub) POST /clients/:id/commands
  // ============================================================
  app.post("/clients/:clientId/commands", async (c) => {
    const clientId = c.req.param("clientId");
    if (!clientId) {
      return c.text("Missing client ID", 400);
    }

    try {
      const command = (await c.req.json()) as ClientCommand;
      log(`Client command: ${clientId} -> ${command.type}`);

      // Handle client commands
      await handleClientCommand(
        db,
        streams,
        approvalManager,
        adapter,
        clientId,
        command,
      );

      return c.json({ success: true });
    } catch (error) {
      log(`Error handling client command: ${error}`);
      return c.json(
        { error: error instanceof Error ? error.message : "Unknown error" },
        500,
      );
    }
  });

  // ============================================================
  // REST Endpoints for Client Data Fetching
  // ============================================================

  /**
   * GET /clients/:clientId/threads
   * Returns all threads for the client
   */
  app.get("/clients/:clientId/threads", async (c) => {
    const clientId = c.req.param("clientId");
    if (!clientId) {
      return c.text("Missing client ID", 400);
    }

    try {
      const threads = await getThreadsBySource("user", clientId);
      return c.json({ threads });
    } catch (error) {
      log(`Error fetching threads: ${error}`);
      return c.json(
        { error: error instanceof Error ? error.message : "Unknown error" },
        500,
      );
    }
  });

  /**
   * GET /threads/:threadId/messages
   * Returns messages for a thread
   */
  app.get("/threads/:threadId/messages", async (c) => {
    const threadId = c.req.param("threadId");
    if (!threadId) {
      return c.text("Missing thread ID", 400);
    }

    try {
      const messages = await listMessages(threadId);
      return c.json({ messages });
    } catch (error) {
      log(`Error fetching messages: ${error}`);
      return c.json(
        { error: error instanceof Error ? error.message : "Unknown error" },
        500,
      );
    }
  });

  // ============================================================
  // 404 Handler
  // ============================================================
  app.notFound((c) => {
    return c.text("Not Found", 404);
  });

  // Start server with Hono app
  const server = Bun.serve({
    hostname,
    port,
    fetch: app.fetch,
    // Disable idle timeout for SSE connections (they're long-lived)
    idleTimeout: 255, // Max value in seconds (Bun limit)
  });

  log(`Server started on http://${hostname}:${port}`);

  return {
    port,
    hostname,
    server,
    streams,
    adapter,
    approvalManager,
    async stop() {
      log("Stopping server...");
      server.stop();
    },
  };
}

/**
 * Handle worker events (internal - complexity hidden)
 */
async function handleWorkerEvent(
  db: Database,
  streams: StreamManager,
  adapter: OpencodeAdapter | undefined,
  workerId: string,
  event: WorkerEvent,
): Promise<void> {
  switch (event.type) {
    case "register": {
      // Update worker registration in database
      // Use validateWorkerSecret for proper authentication
      const secretHash = event.secretHash || "placeholder";

      await db.query(
        `
        INSERT INTO workers (id, secret_hash, platform, capabilities, tools, status, last_heartbeat)
        VALUES ($1, $2, $3, $4, $5, 'online', NOW())
        ON CONFLICT (id) DO UPDATE SET
          secret_hash = EXCLUDED.secret_hash,
          platform = EXCLUDED.platform,
          capabilities = EXCLUDED.capabilities,
          tools = EXCLUDED.tools,
          status = 'online',
          last_heartbeat = NOW()
      `,
        [
          workerId,
          secretHash,
          JSON.stringify(event.platform || {}),
          event.capabilities,
          JSON.stringify(event.tools),
        ],
      );
      break;
    }

    case "heartbeat": {
      // Update worker heartbeat
      await db.query(
        `
        UPDATE workers
        SET last_heartbeat = NOW(), status = 'online'
        WHERE id = $1
      `,
        [workerId],
      );
      break;
    }

    case "tool.result": {
      // Update tool call with result
      await db.query(
        `
        UPDATE tool_calls
        SET status = $1, result = $2, error = $3, completed_at = NOW()
        WHERE id = $4
      `,
        [
          event.error ? "failed" : "completed",
          event.result ? JSON.stringify(event.result) : null,
          event.error ? JSON.stringify(event.error) : null,
          event.callId,
        ],
      );

      // Note: OpenCode adapter handles tool results via MCP executor
      // No direct notification needed here

      // Notify clients about tool completion - lookup thread, find subscribers, send event
      const toolCallResult = await db.query<{ thread_id: string }>(
        `SELECT thread_id FROM tool_calls WHERE id = $1`,
        [event.callId],
      );

      if (toolCallResult.rows.length > 0 && toolCallResult.rows[0]) {
        const threadId = toolCallResult.rows[0].thread_id;
        const subscribedClients = await getClientsForThread(threadId);

        // Broadcast to all subscribed clients
        for (const clientId of subscribedClients) {
          streams.publish("client", clientId, {
            type: "tool.result",
            callId: event.callId,
            result: event.result,
            error: event.error,
          });
        }
      }
      break;
    }
  }
}

/**
 * Handle client commands (internal - complexity hidden)
 */
async function handleClientCommand(
  db: Database,
  streams: StreamManager,
  approvalManager: ApprovalManager,
  adapter: OpencodeAdapter | undefined,
  clientId: string,
  command: ClientCommand,
): Promise<void> {
  console.log(
    `[DEBUG] handleClientCommand called - type: ${command.type}, clientId: ${clientId}`,
  );

  switch (command.type) {
    case "message.send": {
      console.log("[DEBUG] Handling message.send command:", command);

      // Create thread if not provided
      let threadId = command.threadId;
      if (!threadId) {
        console.log("[DEBUG] No threadId provided, creating new thread");
        const thread = await createThread({
          sourceType: "user",
          sourceId: clientId,
        });
        threadId = thread.id;
        console.log("[DEBUG] Created new thread:", threadId);

        // Publish thread.created event to client
        console.log(
          "[DEBUG] Publishing thread.created event to client:",
          clientId,
        );
        streams.publish("client", clientId, {
          type: "thread.created",
          thread,
        });
      }

      // Only create message if content is not empty
      // Empty content means just create the thread
      if (command.content.trim()) {
        console.log("[DEBUG] Creating user message in thread:", threadId);
        const message = await createMessage({
          threadId,
          role: "user",
          content: command.content,
        });

        // Publish message event to client
        console.log("[DEBUG] Publishing message event to client:", clientId);
        streams.publish("client", clientId, {
          type: "message",
          message,
        });

        // Trigger OpenCode adapter for LLM processing (async execution)
        if (adapter) {
          console.log(
            "[DEBUG] Triggering OpenCode adapter for thread:",
            threadId,
          );
          // Run asynchronously without blocking the command response
          adapter.runConversation(threadId, command.content).catch((error) => {
            console.error("[ERROR] OpenCode adapter failed:", error);
            // Publish error event to client
            streams.publish("client", clientId, {
              type: "error",
              message: error instanceof Error ? error.message : "Unknown error",
              threadId,
            });
          });
        } else {
          console.log(
            "[DEBUG] No OpenCode adapter configured, skipping LLM processing",
          );
        }
      } else {
        console.log(
          "[DEBUG] Empty message content - thread created but no message added",
        );
      }

      break;
    }

    case "approval.resolve": {
      console.log("[DEBUG] Handling approval.resolve command:", command);
      // Resolve approval using ApprovalManager
      await approvalManager.resolveApproval(
        command.approvalId,
        command.decision,
        clientId,
      );
      break;
    }

    case "thread.cancel": {
      console.log("[DEBUG] Handling thread.cancel command:", command);

      // Set thread status to cancelled
      await updateThreadStatus(command.threadId, "cancelled");

      // Cancel OpenCode conversation if adapter is available
      if (adapter) {
        try {
          await adapter.cancelConversation(command.threadId);
        } catch (error) {
          console.error("[ERROR] Failed to cancel conversation:", error);
        }
      }

      // Cancel all pending tool calls for this thread
      const cancelledCount = await cancelThreadToolCalls(command.threadId);
      console.log(`[DEBUG] Cancelled ${cancelledCount} pending tool calls`);

      // Notify subscribed clients about cancellation
      const subscribedClients = await getClientsForThread(command.threadId);
      for (const subscribedClientId of subscribedClients) {
        streams.publish("client", subscribedClientId, {
          type: "thread.cancelled",
          threadId: command.threadId,
        });
      }

      break;
    }

    case "thread.subscribe": {
      console.log("[DEBUG] Handling thread.subscribe command:", command);
      await subscribeToThread(clientId, command.threadId);

      // Acknowledge subscription
      streams.publish("client", clientId, {
        type: "thread.subscribed",
        threadId: command.threadId,
      });
      break;
    }

    case "thread.unsubscribe": {
      console.log("[DEBUG] Handling thread.unsubscribe command:", command);
      await unsubscribeFromThread(clientId, command.threadId);

      // Acknowledge unsubscription
      streams.publish("client", clientId, {
        type: "thread.unsubscribed",
        threadId: command.threadId,
      });
      break;
    }
  }
}
