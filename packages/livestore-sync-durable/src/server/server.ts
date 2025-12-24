/**
 * Hono HTTP server for LiveStore sync proxy
 *
 * Routes:
 * - POST /v1/livestore/:logId/push - Push events
 * - POST /v1/livestore/:logId/pull - Pull events batch
 * - GET /v1/livestore/:logId/pull/live - SSE stream
 * - GET /v1/livestore/:logId/ping - Health check
 */

import { Hono } from "hono";
import { cors } from "hono/cors";
import { formatSSEMessage } from "../codec.ts";
import type {
  ErrorResponse,
  PingResponse,
  PullRequest,
  PullResponse,
  PushRequest,
  PushResponse,
} from "../protocol.ts";
import type { LiveStoreEvent, SyncEvent } from "../types.ts";
import { InvalidPayload, SeqNumConflict } from "../types.ts";
import type { Sequencer } from "./sequencer.ts";
import type { Store } from "./store.ts";

/**
 * Server configuration
 */
export interface SyncProxyConfig {
  /** Sequencer for managing seqNums */
  sequencer: Sequencer;
  /** Store for Durable Streams persistence */
  store: Store;
  /** Enable CORS (default: true) */
  cors?: boolean;
}

/**
 * Create sync proxy Hono app
 */
export function createSyncProxy(config: SyncProxyConfig): Hono {
  const app = new Hono();
  const { sequencer, store } = config;

  // Enable CORS if requested
  if (config.cors !== false) {
    app.use("/*", cors());
  }

  /**
   * POST /v1/livestore/:logId/push - Push events to log
   */
  // biome-ignore lint/suspicious/noExplicitAny: Hono context type from peer dependency
  app.post("/v1/livestore/:logId/push", async (c: any) => {
    const logId = c.req.param("logId");

    try {
      // Parse request body
      const body = await c.req.json();
      const request = body as PushRequest;

      console.log(
        `[sync-proxy] PUSH ${logId}: ${request.events?.length ?? 0} events`,
      );

      if (!Array.isArray(request.events) || request.events.length === 0) {
        const error: ErrorResponse = {
          error: "InvalidPayload",
          message: "events must be a non-empty array",
        };
        return c.json(error, 400);
      }

      // Validate events
      const events = request.events as LiveStoreEvent[];

      // Execute push with mutex
      const result = await sequencer.withLock(logId, async () => {
        // Validate batch against current head
        sequencer.validateBatch(logId, events);

        // Wrap events in SyncEvent format
        const syncEvents: SyncEvent[] = events.map((event) => ({
          type: "livestore.event.v1" as const,
          logId,
          event,
        }));

        // Append to Durable Streams
        const lastOffset = await store.append(logId, syncEvents);

        // Update head
        const lastEvent = events[events.length - 1];
        if (!lastEvent) {
          throw new InvalidPayload({
            reason: "Empty batch after validation",
            payload: events,
          });
        }
        const newHead = lastEvent.seqNum;
        sequencer.updateHead(logId, newHead);

        return { lastOffset, count: events.length };
      });

      // Build response
      const response: PushResponse = {
        success: true,
        count: result.count,
        metadata: { offset: result.lastOffset },
      };

      return c.json(response, 200);
    } catch (error) {
      // Handle validation errors
      if (error instanceof SeqNumConflict) {
        const errorResponse: ErrorResponse = {
          error: "SeqNumConflict",
          message: `Expected parentSeqNum ${error.expected}, got ${error.received}`,
          details: error,
        };
        return c.json(errorResponse, 409);
      }

      if (error instanceof InvalidPayload) {
        const errorResponse: ErrorResponse = {
          error: "InvalidPayload",
          message: error.reason,
          details: error,
        };
        return c.json(errorResponse, 400);
      }

      // Unknown error
      const errorResponse: ErrorResponse = {
        error: "InternalError",
        message: error instanceof Error ? error.message : "Unknown error",
      };
      return c.json(errorResponse, 500);
    }
  });

  /**
   * POST /v1/livestore/:logId/pull - Pull events in batch mode
   */
  // biome-ignore lint/suspicious/noExplicitAny: Hono context type from peer dependency
  app.post("/v1/livestore/:logId/pull", async (c: any) => {
    const logId = c.req.param("logId");

    try {
      // Parse request body
      const body = await c.req.json();
      const request = body as PullRequest;

      const offset = request.fromOffset;
      const limit = request.limit ?? 100;

      console.log(
        `[sync-proxy] PULL ${logId}: offset=${offset ?? "start"}, limit=${limit}`,
      );

      // Read from store
      const result = await store.read(logId, offset, limit);

      console.log(
        `[sync-proxy] PULL result: ${result.events.length} events, hasMore=${result.hasMore}`,
      );

      // Build response
      const response: PullResponse = {
        events: result.events,
        metadata: {
          offset: result.lastOffset ?? offset ?? "",
        },
        hasMore: result.hasMore,
      };

      return c.json(response, 200);
    } catch (error) {
      const errorResponse: ErrorResponse = {
        error: "InternalError",
        message: error instanceof Error ? error.message : "Unknown error",
      };
      return c.json(errorResponse, 500);
    }
  });

  /**
   * GET /v1/livestore/:logId/pull/live - SSE stream
   */
  // biome-ignore lint/suspicious/noExplicitAny: Hono context type from peer dependency
  app.get("/v1/livestore/:logId/pull/live", async (c: any) => {
    const logId = c.req.param("logId");
    const offset = c.req.query("offset");

    try {
      // Get SSE stream from store
      const dsStream = await store.streamSSE(logId, offset);

      // Set SSE headers
      c.header("Content-Type", "text/event-stream");
      c.header("Cache-Control", "no-cache");
      c.header("Connection", "keep-alive");

      // Transform Durable Streams output to SSE format
      const sseStream = new ReadableStream({
        async start(controller) {
          // Send connected event
          controller.enqueue(
            new TextEncoder().encode(
              'event: connected\ndata: {"status":"ok"}\n\n',
            ),
          );

          try {
            const reader = dsStream.getReader();
            const decoder = new TextDecoder();

            while (true) {
              const { done, value } = await reader.read();

              if (done) break;

              // Decode chunk
              const chunk = decoder.decode(value, { stream: true });

              // Each chunk should be a SyncEvent JSON
              // Format as SSE message
              try {
                const { decodeSyncEvent } = await import("../codec.ts");
                const event = decodeSyncEvent(JSON.parse(chunk));
                const sseMessage = formatSSEMessage(event);
                controller.enqueue(new TextEncoder().encode(sseMessage));
              } catch (err) {
                // If parsing fails, send error event
                const errorMsg = `event: error\ndata: {"message":"${err instanceof Error ? err.message : "Parse error"}"}\n\n`;
                controller.enqueue(new TextEncoder().encode(errorMsg));
              }
            }
          } catch (err) {
            const errorMsg = `event: error\ndata: {"message":"${err instanceof Error ? err.message : "Stream error"}"}\n\n`;
            controller.enqueue(new TextEncoder().encode(errorMsg));
          } finally {
            controller.close();
          }
        },
      });

      return new Response(sseStream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    } catch (error) {
      const errorResponse: ErrorResponse = {
        error: "InternalError",
        message: error instanceof Error ? error.message : "Unknown error",
      };
      return c.json(errorResponse, 500);
    }
  });

  /**
   * GET /v1/livestore/:logId/ping - Health check
   */
  // biome-ignore lint/suspicious/noExplicitAny: Hono context type from peer dependency
  app.get("/v1/livestore/:logId/ping", async (c: any) => {
    const response: PingResponse = {
      ok: true,
      timestamp: Date.now(),
    };
    return c.json(response, 200);
  });

  return app;
}
