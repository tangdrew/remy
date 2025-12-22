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

import type { Database } from './db/client'
import { StreamManager } from './streams'
import type { WorkerEvent, ClientCommand } from '@remy/core/protocol'

export interface ServerOptions {
  /** Database instance */
  db: Database
  /** Port to listen on (default: 3000) */
  port?: number
  /** Hostname to bind to (default: 'localhost') */
  hostname?: string
  /** Enable verbose logging */
  verbose?: boolean
}

export interface Server {
  /** Server port */
  port: number
  /** Server hostname */
  hostname: string
  /** Stop the server */
  stop: () => Promise<void>
  /** Get stream manager */
  streams: StreamManager
  /** Underlying Bun server */
  server: ReturnType<typeof Bun.serve>
}

/**
 * Create and start the Remy Hub HTTP server
 *
 * Deep module: Simple interface, hides all routing and SSE complexity
 */
export async function createServer(options: ServerOptions): Promise<Server> {
  const { db, port = 3000, hostname = 'localhost', verbose = false } = options

  const streams = new StreamManager()

  const log = (message: string, ...args: unknown[]) => {
    if (verbose) {
      console.log(`[server] ${message}`, ...args)
    }
  }

  const server = Bun.serve({
    hostname,
    port,
    async fetch(req) {
      const url = new URL(req.url)
      const method = req.method

      log(`${method} ${url.pathname}`)

      // ============================================================
      // Health Check
      // ============================================================
      if (method === 'GET' && url.pathname === '/health') {
        return new Response(
          JSON.stringify({
            status: 'ok',
            timestamp: new Date().toISOString(),
            connections: streams.getSubscriptionCount(),
          }),
          {
            headers: { 'Content-Type': 'application/json' },
          }
        )
      }

      // ============================================================
      // Worker SSE Connection (GET /workers/:id/commands)
      // ============================================================
      const workerConnectMatch = url.pathname.match(/^\/workers\/([^/]+)\/commands$/)
      if (method === 'GET' && workerConnectMatch) {
        const workerId = workerConnectMatch[1]
        if (!workerId) {
          return new Response('Missing worker ID', { status: 400 })
        }

        log(`Worker connecting: ${workerId}`)

        const stream = streams.subscribe('worker', workerId)

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        })
      }

      // ============================================================
      // Client SSE Connection (GET /clients/:id/events)
      // ============================================================
      const clientConnectMatch = url.pathname.match(/^\/clients\/([^/]+)\/events$/)
      if (method === 'GET' && clientConnectMatch) {
        const clientId = clientConnectMatch[1]
        if (!clientId) {
          return new Response('Missing client ID', { status: 400 })
        }

        log(`Client connecting: ${clientId}`)

        const stream = streams.subscribe('client', clientId)

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        })
      }

      // ============================================================
      // Worker Events (Worker → Hub) POST /workers/:id/events
      // ============================================================
      const workerEventsMatch = url.pathname.match(/^\/workers\/([^/]+)\/events$/)
      if (method === 'POST' && workerEventsMatch) {
        const workerId = workerEventsMatch[1]
        if (!workerId) {
          return new Response('Missing worker ID', { status: 400 })
        }

        try {
          const event = (await req.json()) as WorkerEvent
          log(`Worker event: ${workerId} -> ${event.type}`)

          // Handle worker events
          await handleWorkerEvent(db, streams, workerId, event)

          return new Response(JSON.stringify({ success: true }), {
            headers: { 'Content-Type': 'application/json' },
          })
        } catch (error) {
          log(`Error handling worker event: ${error}`)
          return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
            {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }
          )
        }
      }

      // ============================================================
      // Client Commands (Client → Hub) POST /clients/:id/commands
      // ============================================================
      const clientCommandsMatch = url.pathname.match(/^\/clients\/([^/]+)\/commands$/)
      if (method === 'POST' && clientCommandsMatch) {
        const clientId = clientCommandsMatch[1]
        if (!clientId) {
          return new Response('Missing client ID', { status: 400 })
        }

        try {
          const command = (await req.json()) as ClientCommand
          log(`Client command: ${clientId} -> ${command.type}`)

          // Handle client commands
          await handleClientCommand(db, streams, clientId, command)

          return new Response(JSON.stringify({ success: true }), {
            headers: { 'Content-Type': 'application/json' },
          })
        } catch (error) {
          log(`Error handling client command: ${error}`)
          return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
            {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }
          )
        }
      }

      // ============================================================
      // Not Found
      // ============================================================
      return new Response('Not Found', { status: 404 })
    },
  })

  log(`Server started on http://${hostname}:${port}`)

  return {
    port,
    hostname,
    server,
    streams,
    async stop() {
      log('Stopping server...')
      server.stop()
    },
  }
}

/**
 * Handle worker events (internal - complexity hidden)
 */
async function handleWorkerEvent(
  db: Database,
  streams: StreamManager,
  workerId: string,
  event: WorkerEvent
): Promise<void> {
  switch (event.type) {
    case 'register': {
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
          'placeholder', // TODO: Implement proper auth
          JSON.stringify({}),
          event.capabilities,
          JSON.stringify(event.tools),
        ]
      )
      break
    }

    case 'heartbeat': {
      // Update worker heartbeat
      await db.query(
        `
        UPDATE workers
        SET last_heartbeat = NOW(), status = 'online'
        WHERE id = $1
      `,
        [workerId]
      )
      break
    }

    case 'tool.result': {
      // Update tool call with result
      await db.query(
        `
        UPDATE tool_calls
        SET status = $1, result = $2, error = $3, completed_at = NOW()
        WHERE id = $4
      `,
        [
          event.error ? 'failed' : 'completed',
          event.result ? JSON.stringify(event.result) : null,
          event.error ? JSON.stringify(event.error) : null,
          event.callId,
        ]
      )

      // TODO: Notify clients about tool completion
      break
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
  command: ClientCommand
): Promise<void> {
  switch (command.type) {
    case 'message.send': {
      // TODO: Create thread if needed, add message, trigger LLM
      break
    }

    case 'approval.resolve': {
      // TODO: Update approval status, resume tool execution
      break
    }

    case 'thread.cancel': {
      // TODO: Cancel running thread, notify workers
      break
    }
  }
}
