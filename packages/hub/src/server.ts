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

export interface ServerOptions {
  /** Database instance */
  db: Database;
  /** Port to listen on (default: 3000) */
  port?: number;
  /** Hostname to bind to (default: 'localhost') */
  hostname?: string;
  /** Enable verbose logging */
  verbose?: boolean;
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
  /** Underlying Bun server */
  server: ReturnType<typeof Bun.serve>;
}

/**
 * Create and start the Remy Hub HTTP server
 *
 * Deep module: Simple interface, hides all routing and SSE complexity
 */
export async function createServer(options: ServerOptions): Promise<Server> {
  const { db, port = 3000, hostname = "localhost", verbose = false } = options;

  const streams = new StreamManager();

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
      await handleWorkerEvent(db, streams, workerId, event);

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
      await handleClientCommand(db, streams, clientId, command);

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
   * GET /threads/:threadId
   * Returns a single thread
   */
  app.get("/threads/:threadId", async (c) => {
    const threadId = c.req.param("threadId");
    if (!threadId) {
      return c.text("Missing thread ID", 400);
    }

    try {
      const thread = await getThread(threadId);
      if (!thread) {
        return c.text("Thread not found", 404);
      }
      return c.json({ thread });
    } catch (error) {
      log(`Error fetching thread: ${error}`);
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
  _streams: StreamManager,
  workerId: string,
  event: WorkerEvent,
): Promise<void> {
  switch (event.type) {
    case "register": {
      // Update worker registration in database
      // Note: secret_hash is required - in production this would come from auth
      // For now, use a placeholder since SSE connections don't have auth headers
      await db.query(
        `
        INSERT INTO workers (id, secret_hash, platform, capabilities, tools, status, last_heartbeat)
        VALUES ($1, $2, $3, $4, $5, 'online', NOW())
        ON CONFLICT (id) DO UPDATE SET
          platform = EXCLUDED.platform,
          capabilities = EXCLUDED.capabilities,
          tools = EXCLUDED.tools,
          status = 'online',
          last_heartbeat = NOW()
      `,
        [
          workerId,
          "placeholder", // TODO: Implement proper auth
          JSON.stringify({}),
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

      // TODO: Notify clients about tool completion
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

        // TODO: Trigger LLM processing
        console.log(
          "[DEBUG] TODO: Trigger LLM processing for thread:",
          threadId,
        );
      } else {
        console.log(
          "[DEBUG] Empty message content - thread created but no message added",
        );
      }

      break;
    }

    case "approval.resolve": {
      console.log("[DEBUG] Handling approval.resolve command:", command);
      // TODO: Update approval status, resume tool execution
      break;
    }

    case "thread.cancel": {
      console.log("[DEBUG] Handling thread.cancel command:", command);
      // TODO: Cancel running thread, notify workers
      break;
    }
  }
}
