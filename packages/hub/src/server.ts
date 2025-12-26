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

import type { ClientCommand, WorkerEvent } from '@remy/core/protocol'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createHubAgent, runAgentConversation } from './agent'
import { createModel, getDefaultModelConfig, type ModelConfig } from './agent/model-factory'
import { createWorkerTools } from './agent/worker-tools'
import { ApprovalManager } from './approval/manager'
import type { Store } from './db/client'
import { events, tables } from './db/client'
import {
  cancelThreadToolCalls,
  createMessage,
  createThread,
  deleteThread,
  getThreadsBySource,
  listMessages,
  updateThread,
  updateThreadStatus,
} from './db/queries'
import { getClientsForThread, subscribeToThread, unsubscribeFromThread } from './registry/clients'
import { StreamManager } from './streams'
import { createHubSyncServer } from './sync-server'

export interface ServerOptions {
  /** Store instance */
  store: Store
  /** Data directory for LiveStore databases (required for sync) */
  dataDir: string
  /** Port to listen on (default: 3000) */
  port?: number
  /** Hostname to bind to (default: 'localhost') */
  hostname?: string
  /** Enable verbose logging */
  verbose?: boolean
  /** Model configuration for AI SDK agent */
  modelConfig?: ModelConfig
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
  /** Get approval manager */
  approvalManager: ApprovalManager
  /** Underlying Bun server */
  server: ReturnType<typeof Bun.serve>
}

/**
 * Create and start the Remy Hub HTTP server
 *
 * Deep module: Simple interface, hides all routing and SSE complexity
 */
export async function createServer(options: ServerOptions): Promise<Server> {
  const {
    store,
    dataDir,
    port = 3000,
    hostname = 'localhost',
    verbose = false,
    modelConfig = getDefaultModelConfig(),
  } = options

  const streams = new StreamManager()
  const approvalManager = new ApprovalManager(store, streams)

  // Create sync server for direct hub sync (reads from LiveStore's eventlog database)
  const syncServer = createHubSyncServer({ dataDir, verbose })

  // Create model for AI SDK agent
  const model = createModel(modelConfig)
  if (verbose) {
    console.log(`[server] Created AI SDK model: ${modelConfig.provider}/${modelConfig.modelId}`)
  }

  // Create worker tools from connected workers
  // Note: This will be refreshed when workers register/unregister
  const workerTools = await createWorkerTools(store, streams, approvalManager)
  if (verbose) {
    console.log(`[server] Loaded ${Object.keys(workerTools).length} worker tools`)
  }

  // Create AI SDK agent configuration
  const agentConfig = createHubAgent({ model, streamManager: streams })
  if (verbose) {
    console.log(`[server] AI SDK agent configured`)
  }

  const log = (message: string, ...args: unknown[]) => {
    if (verbose) {
      console.log(`[server] ${message}`, ...args)
    }
  }

  // Create Hono app
  const app = new Hono()

  // Enable CORS for web client access
  app.use(
    '*',
    cors({
      origin: '*', // Allow any origin in dev - restrict in production
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Accept'],
      exposeHeaders: ['Content-Type'],
    })
  )

  // Mount sync server routes (always enabled)
  log('Mounting sync server at /sync/*')
  app.route('/sync', syncServer)

  // Logging middleware
  app.use('*', async (c, next) => {
    log(`${c.req.method} ${c.req.path}`)
    await next()
  })

  // ============================================================
  // Health Check
  // ============================================================
  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      connections: streams.getSubscriptionCount(),
    })
  })

  // ============================================================
  // Worker SSE Connection (GET /workers/:id/commands)
  // ============================================================
  app.get('/workers/:workerId/commands', (c) => {
    const workerId = c.req.param('workerId')
    if (!workerId) {
      return c.text('Missing worker ID', 400)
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
  })

  // ============================================================
  // Client SSE Connection (GET /clients/:id/events)
  // ============================================================
  app.get('/clients/:clientId/events', (c) => {
    const clientId = c.req.param('clientId')
    if (!clientId) {
      return c.text('Missing client ID', 400)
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
  })

  // ============================================================
  // Worker Events (Worker → Hub) POST /workers/:id/events
  // ============================================================
  app.post('/workers/:workerId/events', async (c) => {
    const workerId = c.req.param('workerId')
    if (!workerId) {
      return c.text('Missing worker ID', 400)
    }

    try {
      const event = (await c.req.json()) as WorkerEvent
      log(`Worker event: ${workerId} -> ${event.type}`)

      // Handle worker events
      await handleWorkerEvent(store, streams, workerId, event)

      return c.json({ success: true })
    } catch (error) {
      console.error(`Error handling worker event:`, error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // Client Commands (Client → Hub) POST /clients/:id/commands
  // ============================================================
  app.post('/clients/:clientId/commands', async (c) => {
    const clientId = c.req.param('clientId')
    if (!clientId) {
      return c.text('Missing client ID', 400)
    }

    try {
      const command = (await c.req.json()) as ClientCommand
      log(`Client command: ${clientId} -> ${command.type}`)

      // Handle client commands
      await handleClientCommand(
        store,
        streams,
        approvalManager,
        agentConfig,
        workerTools,
        clientId,
        command
      )

      return c.json({ success: true })
    } catch (error) {
      // Always log errors to console for debugging
      console.error(`[ERROR] Client command failed for ${clientId}:`, error)
      if (error instanceof Error && error.stack) {
        console.error(`[ERROR] Stack trace:`, error.stack)
      }
      log(`Error handling client command: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // REST Endpoints for Client Data Fetching
  // ============================================================

  /**
   * GET /clients/:clientId/threads
   * Returns all threads for the client
   */
  app.get('/clients/:clientId/threads', async (c) => {
    const clientId = c.req.param('clientId')
    if (!clientId) {
      return c.text('Missing client ID', 400)
    }

    try {
      const threads = await getThreadsBySource('user', clientId)
      return c.json({ threads })
    } catch (error) {
      log(`Error fetching threads: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /threads/:threadId/messages
   * Returns messages for a thread
   */
  app.get('/threads/:threadId/messages', async (c) => {
    const threadId = c.req.param('threadId')
    if (!threadId) {
      return c.text('Missing thread ID', 400)
    }

    try {
      const messages = await listMessages(threadId)
      return c.json({ messages })
    } catch (error) {
      log(`Error fetching messages: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // 404 Handler
  // ============================================================
  app.notFound((c) => {
    return c.text('Not Found', 404)
  })

  // Start server with Hono app
  const server = Bun.serve({
    hostname,
    port,
    fetch: app.fetch,
    // Disable idle timeout for SSE connections (they're long-lived)
    idleTimeout: 255, // Max value in seconds (Bun limit)
  })

  log(`Server started on http://${hostname}:${port}`)

  return {
    port,
    hostname,
    server,
    streams,
    approvalManager,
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
  store: Store,
  streams: StreamManager,
  workerId: string,
  event: WorkerEvent
): Promise<void> {
  switch (event.type) {
    case 'register': {
      // Update worker registration in database
      // Use validateWorkerSecret for proper authentication
      const secretHash = event.secretHash || 'placeholder'
      const now = new Date().toISOString()

      try {
        // Check if worker already exists
        // Use where().limit(1) instead of first() which throws on empty results
        const existingRows = store.query(tables.workers.where({ id: workerId }).limit(1))
        const existing = existingRows.length > 0 ? existingRows[0] : null

        if (existing) {
          // Update existing worker
          store.commit(
            events.workerUpdated({
              id: workerId,
              platform: event.platform ? JSON.stringify(event.platform) : undefined,
              capabilities: event.capabilities ? JSON.stringify(event.capabilities) : undefined,
              tools: event.tools ? JSON.stringify(event.tools) : undefined,
              status: 'online',
              last_heartbeat: now,
            })
          )
        } else {
          // Register new worker
          store.commit(
            events.workerRegistered({
              id: workerId,
              name: undefined,
              secret_hash: secretHash,
              platform: event.platform ? JSON.stringify(event.platform) : undefined,
              capabilities: event.capabilities ? JSON.stringify(event.capabilities) : undefined,
              tools: event.tools ? JSON.stringify(event.tools) : undefined,
              status: 'online',
              last_heartbeat: now,
              created_at: now,
            })
          )
        }
      } catch (err) {
        console.error('Worker registration error:', err)
        throw err
      }
      break
    }

    case 'heartbeat': {
      // Update worker heartbeat
      const now = new Date().toISOString()
      store.commit(
        events.workerUpdated({
          id: workerId,
          status: 'online',
          last_heartbeat: now,
        })
      )
      break
    }

    case 'tool.result': {
      // Update tool call with result
      const now = new Date().toISOString()
      store.commit(
        events.toolCallUpdated({
          id: event.callId,
          status: event.error ? 'failed' : 'completed',
          result: event.result ? JSON.stringify(event.result) : undefined,
          error: event.error ? JSON.stringify(event.error) : undefined,
          completed_at: now,
        })
      )

      // Notify clients about tool completion - lookup thread using store.query
      const { tables } = await import('./db/client.js')
      const toolCallResult = store.query(tables.tool_calls.where({ id: event.callId }))

      if (toolCallResult.length > 0 && toolCallResult[0]) {
        const threadId = toolCallResult[0].thread_id
        const subscribedClients = await getClientsForThread(threadId)

        // Broadcast to all subscribed clients
        for (const clientId of subscribedClients) {
          streams.publish('client', clientId, {
            type: 'tool.result',
            callId: event.callId,
            result: event.result,
            error: event.error,
          })
        }
      }
      break
    }
  }
}

/**
 * Handle client commands (internal - complexity hidden)
 */
async function handleClientCommand(
  _store: Store,
  streams: StreamManager,
  approvalManager: ApprovalManager,
  agentConfig: ReturnType<typeof createHubAgent> | null,
  workerTools: Awaited<ReturnType<typeof createWorkerTools>>,
  clientId: string,
  command: ClientCommand
): Promise<void> {
  console.log(`[DEBUG] handleClientCommand called - type: ${command.type}, clientId: ${clientId}`)

  switch (command.type) {
    case 'message.send': {
      console.log('[DEBUG] Handling message.send command:', command)

      // Create thread if not provided
      let threadId = command.threadId
      if (!threadId) {
        console.log('[DEBUG] No threadId provided, creating new thread')
        const thread = await createThread({
          sourceType: 'user',
          sourceId: clientId,
        })
        threadId = thread.id
        console.log('[DEBUG] Created new thread:', threadId)

        // Publish thread.created event to client
        console.log('[DEBUG] Publishing thread.created event to client:', clientId)
        streams.publish('client', clientId, {
          type: 'thread.created',
          thread,
        })
      }

      // Only create message if content is provided and not empty
      // Empty/missing content means just create the thread
      const content = command.content ?? ''
      if (content.trim()) {
        console.log('[DEBUG] Creating user message in thread:', threadId)
        const message = await createMessage({
          threadId,
          role: 'user',
          content,
        })

        // Publish message event to client
        console.log('[DEBUG] Publishing message event to client:', clientId)
        streams.publish('client', clientId, {
          type: 'message',
          message,
        })

        // Trigger AI SDK agent for LLM processing (async execution)
        if (agentConfig) {
          console.log('[DEBUG] Triggering AI SDK agent for thread:', threadId)
          // Run asynchronously without blocking the command response
          runAgentConversation(
            agentConfig,
            content,
            { threadId, clientId },
            streams,
            workerTools
          ).catch((error) => {
            console.error('[ERROR] AI SDK agent failed:', error)
            // Publish error event to client
            streams.publish('client', clientId, {
              type: 'error',
              message: error instanceof Error ? error.message : 'Unknown error',
              threadId,
            })
          })
        } else {
          console.log('[DEBUG] No AI SDK agent config, skipping LLM processing')
        }
      } else {
        console.log('[DEBUG] Empty message content - thread created but no message added')
      }

      break
    }

    case 'approval.resolve': {
      console.log('[DEBUG] Handling approval.resolve command:', command)
      // Resolve approval using ApprovalManager
      approvalManager.resolveApproval(command.approvalId, command.decision === 'approved')
      break
    }

    case 'thread.cancel': {
      console.log('[DEBUG] Handling thread.cancel command:', command)

      // Set thread status to cancelled
      await updateThreadStatus(command.threadId, 'cancelled')

      // Note: AI SDK agent cancellation handled by thread status update
      // The agent will check thread status and abort if cancelled

      // Cancel all pending tool calls for this thread
      const cancelledCount = await cancelThreadToolCalls(command.threadId)
      console.log(`[DEBUG] Cancelled ${cancelledCount} pending tool calls`)

      // Notify subscribed clients about cancellation
      const subscribedClients = await getClientsForThread(command.threadId)
      for (const subscribedClientId of subscribedClients) {
        streams.publish('client', subscribedClientId, {
          type: 'thread.cancelled',
          threadId: command.threadId,
        })
      }

      break
    }

    case 'thread.subscribe': {
      console.log('[DEBUG] Handling thread.subscribe command:', command)
      await subscribeToThread(clientId, command.threadId)

      // Acknowledge subscription
      streams.publish('client', clientId, {
        type: 'thread.subscribed',
        threadId: command.threadId,
      })
      break
    }

    case 'thread.unsubscribe': {
      console.log('[DEBUG] Handling thread.unsubscribe command:', command)
      await unsubscribeFromThread(clientId, command.threadId)

      // Acknowledge unsubscription
      streams.publish('client', clientId, {
        type: 'thread.unsubscribed',
        threadId: command.threadId,
      })
      break
    }

    case 'thread.rename': {
      console.log('[DEBUG] Handling thread.rename command:', command)
      await updateThread(command.threadId, { title: command.title })

      // Acknowledge rename
      streams.publish('client', clientId, {
        type: 'thread.renamed',
        threadId: command.threadId,
        title: command.title,
      })
      break
    }

    case 'thread.delete': {
      console.log('[DEBUG] Handling thread.delete command:', command)
      await deleteThread(command.threadId)

      // Acknowledge deletion
      streams.publish('client', clientId, {
        type: 'thread.deleted',
        threadId: command.threadId,
      })
      break
    }
  }
}
