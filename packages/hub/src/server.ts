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

import type { Message, ToolConfig, ToolAccessLevel } from '@remy/core'
import type { ClientCommand, WorkerEvent } from '@remy/core/protocol'
import { stateSchema, type ToolCallState, type WorkerState } from '@remy/core/state/schema'
import { createTracingLayerFromEnv } from '@remy/core/tracing'
import type { CoreMessage } from 'ai'
import { eq } from 'drizzle-orm'
import { Effect } from 'effect'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createHubAgent, runAgentConversation } from './agent'
import { createModel, getDefaultModelConfig, type ModelConfig } from './agent/model-factory'
import { generateThreadTitle } from './agent/title-generator'
import { createWorkerTools } from './agent/worker-tools'
import { ApprovalManager } from './approval/manager'
import type { HubDatabase } from './db/drizzle-client'
import { outbox, toolCalls, workers } from './db/drizzle-schema'

/** Stream name for state events */
const STATE_STREAM = 'state:default'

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
import { getThread } from './db/queries/threads'
import { parseTaskMentions, formatTaskContext } from './utils/parse-mentions'
import { handleWorkerResult } from './mcp/executor'
import { getAvailableTools } from './mcp/tools'
import { getClientsForThread, subscribeToThread, unsubscribeFromThread } from './registry/clients'
import { checkWorkerTimeouts } from './registry/workers'
import {
  Scheduler,
  ScheduleExecutor,
  syncSchedulesToDatabase,
  getDefaultSchedulesDir,
  registerBuiltinFunctions,
  setFunctionContext,
  type PluginConfigs,
} from './scheduler'
import { functionRegistry } from './scheduler/function-registry.js'
import { StreamManager } from './streams'

export interface ServerOptions {
  /** Database instance */
  db: HubDatabase
  /** Port to listen on (default: 3000) */
  port?: number
  /** Hostname to bind to (default: 'localhost') */
  hostname?: string
  /** Enable verbose logging */
  verbose?: boolean
  /** Model configuration for AI SDK agent */
  modelConfig?: ModelConfig
  /** Plugin configurations for scheduled functions (obsidian, etc.) */
  pluginConfigs?: PluginConfigs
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
    db,
    port = 3000,
    hostname = 'localhost',
    verbose = false,
    modelConfig = await getDefaultModelConfig(),
    pluginConfigs = {},
  } = options

  // Initialize distributed tracing with Effect
  // Configure via OTEL_EXPORTER env var: 'console' | 'otlp' | 'none'
  const TracingLive = createTracingLayerFromEnv('remy-hub')

  // Helper to run traced effects
  const runEffect = <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.runPromise(effect.pipe(Effect.provide(TracingLive)))

  const serverStartTime = new Date()
  const streams = new StreamManager()
  const approvalManager = new ApprovalManager(db, streams)

  // Mark all workers offline on startup - they'll re-register when they connect
  // This prevents stale workers from being used for tool routing
  await checkWorkerTimeouts(0) // 0ms timeout = mark all as offline
  if (verbose) {
    console.log(`[server] Marked all workers offline on startup`)
  }

  // Create model for AI SDK agent
  const model = createModel(modelConfig)
  if (verbose) {
    console.log(`[server] Created AI SDK model: ${modelConfig.provider}/${modelConfig.modelId}`)
  }

  // Initialize scheduled functions registry
  // Functions are registered conditionally based on available plugin configs
  setFunctionContext(db, pluginConfigs)
  registerBuiltinFunctions()
  if (verbose) {
    const configuredPlugins = Object.keys(pluginConfigs).filter(
      (k) => pluginConfigs[k as keyof PluginConfigs] !== undefined
    )
    console.log(
      `[server] Registered ${functionRegistry.list().length} scheduled functions ` +
        `(plugins: ${configuredPlugins.length > 0 ? configuredPlugins.join(', ') : 'none'})`
    )
  }

  // Initialize task service for bidirectional Obsidian sync
  // This enables write-back to Obsidian when tasks are completed via UI or agent
  const { initTaskService } = await import('./services/task-service')
  console.log(
    `[server] Initializing task service with obsidian config:`,
    pluginConfigs.obsidian ? 'present' : 'null'
  )
  initTaskService(pluginConfigs.obsidian ?? null, db)
  if (pluginConfigs.obsidian) {
    console.log(`[server] Task service initialized with Obsidian write-back support`)
    console.log(`[server] Obsidian vault path: ${pluginConfigs.obsidian.vaultPath}`)
  }

  // Backfill sort_order for tasks that don't have one (migration from pre-sort_order era)
  const { backfillSortOrders } = await import('./db/queries/tasks')
  const backfilledCount = await backfillSortOrders()
  if (backfilledCount > 0) {
    console.log(`[server] Backfilled sort_order for ${backfilledCount} tasks`)
  }

  // Create worker tools from connected workers
  // This is mutable and will be refreshed when workers register/unregister
  let workerTools = await createWorkerTools(db, streams, approvalManager)
  if (verbose) {
    console.log(`[server] Loaded ${Object.keys(workerTools).length} worker tools`)
  }

  // Function to refresh worker tools - called when workers register/unregister
  const refreshTools = async () => {
    const newTools = await createWorkerTools(db, streams, approvalManager)
    workerTools = newTools
    if (verbose) {
      console.log(
        `[server] Refreshed worker tools: ${Object.keys(workerTools).length} tools available`
      )
    }
  }

  // Create AI SDK agent configuration with cost tracking support
  const agentConfig = createHubAgent({
    model,
    streamManager: streams,
    modelId: modelConfig.modelId,
    authMode: modelConfig.authMode,
  })
  if (verbose) {
    console.log(
      `[server] AI SDK agent configured (auth: ${modelConfig.authMode}, model: ${modelConfig.modelId})`
    )
  }

  // Create ScheduleExecutor for running scheduled workflows
  // Pass a getter function so executor always gets fresh tools
  const scheduleExecutor = new ScheduleExecutor(
    {
      db,
      streamManager: streams,
      agentConfig,
      getWorkerTools: () => workerTools,
    },
    runAgentConversation
  )
  if (verbose) {
    console.log(`[server] Schedule executor created`)
  }

  // Create Scheduler with callback to execute schedules
  const scheduler = new Scheduler(db, {
    pollInterval: 5_000, // 5 seconds - good balance of precision vs overhead
    lockTimeout: 300_000, // 5 minutes - allows for long-running tasks
    onScheduleTrigger: async (schedule) => {
      try {
        await scheduleExecutor.executeSchedule(schedule)
        if (verbose) {
          console.log(`[server] Executed schedule: ${schedule.name} (${schedule.id})`)
        }
      } catch (error) {
        console.error(`[server] Failed to execute schedule ${schedule.name}:`, error)
      }
    },
  })
  if (verbose) {
    console.log(`[server] Scheduler created`)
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
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Accept'],
      exposeHeaders: ['Content-Type'],
    })
  )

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
  // Auth Status (GET /auth/status)
  // ============================================================
  app.get('/auth/status', (c) => {
    const isOAuth = modelConfig.authMode === 'oauth'
    return c.json({
      provider: 'anthropic',
      authMode: modelConfig.authMode,
      modelId: modelConfig.modelId,
      subscription: isOAuth
        ? { type: 'claude-max', label: 'Claude Max' }
        : { type: 'api-key', label: 'API Key' },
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

      // Handle worker events with Effect tracing
      const effect = Effect.gen(function* () {
        yield* Effect.log(`Worker event: ${workerId} -> ${event.type}`)
        yield* Effect.annotateCurrentSpan({ workerId, eventType: event.type })
        yield* Effect.tryPromise(() =>
          handleWorkerEvent(db, streams, workerId, event, refreshTools)
        )
      }).pipe(Effect.withSpan(`hub.worker.event.${event.type}`))

      await runEffect(effect)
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

      // Handle client commands with Effect tracing
      const effect = Effect.gen(function* () {
        yield* Effect.log(`Client command: ${clientId} -> ${command.type}`)
        yield* Effect.annotateCurrentSpan({ clientId, commandType: command.type })
        return yield* Effect.tryPromise(() =>
          handleClientCommand(
            db,
            streams,
            approvalManager,
            agentConfig,
            workerTools,
            clientId,
            command,
            runEffect
          )
        )
      }).pipe(Effect.withSpan(`hub.client.command.${command.type}`))

      const result = await runEffect(effect)

      // If command returns data, include it in response
      if (result !== undefined) {
        return c.json(result)
      }

      return c.json({ success: true })
    } catch (error) {
      // Always log errors to console for debugging
      console.error(`[ERROR] Client command failed for ${clientId}:`, error)
      if (error instanceof Error && error.stack) {
        console.error(`[ERROR] Stack trace:`, error.stack)
      }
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

  /**
   * GET /threads/:threadId/tool-calls
   * Get all tool calls for a thread
   */
  app.get('/threads/:threadId/tool-calls', async (c) => {
    const threadId = c.req.param('threadId')
    if (!threadId) {
      return c.text('Missing thread ID', 400)
    }

    try {
      const { listToolCalls } = await import('./db/queries/tool-calls')
      const calls = listToolCalls(threadId)
      return c.json({ toolCalls: calls })
    } catch (error) {
      log(`Error fetching tool calls: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // Worker Endpoints
  // ============================================================

  /**
   * GET /workers
   * List all workers with status, tools, capabilities
   */
  app.get('/workers', async (c) => {
    try {
      const { getOnlineWorkers } = await import('./registry/workers')
      const workers = getOnlineWorkers()
      return c.json({ workers })
    } catch (error) {
      log(`Error fetching workers: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * PATCH /workers/:id
   * Update worker name
   */
  app.patch('/workers/:id', async (c) => {
    const workerId = c.req.param('id')
    if (!workerId) {
      return c.text('Missing worker ID', 400)
    }

    try {
      const body = await c.req.json()
      const { name } = body

      if (!name || typeof name !== 'string') {
        return c.json({ error: 'Invalid name' }, 400)
      }

      // Update worker name in database
      db.update(workers).set({ name }).where(eq(workers.id, workerId)).run()

      // Get updated worker
      const updated = db.select().from(workers).where(eq(workers.id, workerId)).get()

      if (!updated) {
        return c.json({ error: 'Worker not found' }, 404)
      }

      return c.json({ worker: updated })
    } catch (error) {
      log(`Error updating worker: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // Schedule Endpoints
  // ============================================================

  /**
   * GET /schedules
   * List all schedules
   */
  app.get('/schedules', async (c) => {
    try {
      const { listSchedules } = await import('./db/queries/schedules')
      const schedules = listSchedules()
      return c.json({ schedules })
    } catch (error) {
      log(`Error fetching schedules: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * POST /schedules
   * Create a new schedule
   *
   * Supports two schedule types:
   * - recurring: requires cron expression
   * - once: requires runAt datetime
   *
   * Supports two execution modes:
   * - agent: executes with AI agent (requires prompt)
   * - function: executes a registered function (requires function name)
   */
  app.post('/schedules', async (c) => {
    try {
      const body = await c.req.json()
      const {
        name,
        type = 'recurring',
        cron,
        runAt,
        enabled,
        execution = 'agent',
        prompt,
        threadTitleTemplate,
        allowedTools,
        function: functionName,
        config,
        timezone,
        retryEnabled,
        maxRetries,
        retryDelayMs,
        retryBackoffMultiplier,
      } = body

      // Validate common required fields
      if (!name) {
        return c.json({ error: 'Missing required field: name' }, 400)
      }

      // Validate execution-specific required fields
      if (execution === 'agent' && !prompt) {
        return c.json({ error: 'Missing required field for agent execution: prompt' }, 400)
      }
      if (execution === 'function') {
        if (!functionName) {
          return c.json({ error: 'Missing required field for function execution: function' }, 400)
        }
        // Validate function exists in registry
        if (!functionRegistry.has(functionName)) {
          return c.json(
            {
              error: `Unknown function: ${functionName}`,
              availableFunctions: functionRegistry.list().map((f) => f.name),
            },
            400
          )
        }
      }

      // Validate type-specific required fields
      if (type === 'recurring' && !cron) {
        return c.json({ error: 'Missing required field for recurring schedule: cron' }, 400)
      }
      if (type === 'once' && !runAt) {
        return c.json({ error: 'Missing required field for one-time schedule: runAt' }, 400)
      }

      const { createSchedule } = await import('./db/queries/schedules')
      const schedule = await createSchedule({
        name,
        type,
        cron: type === 'recurring' ? cron : undefined,
        runAt: type === 'once' ? new Date(runAt) : undefined,
        enabled,
        execution,
        prompt,
        threadTitleTemplate,
        allowedTools,
        function: functionName,
        config,
        timezone,
        retryEnabled,
        maxRetries,
        retryDelayMs,
        retryBackoffMultiplier,
      })

      return c.json({ schedule }, 201)
    } catch (error) {
      log(`Error creating schedule: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * PATCH /schedules/:id
   * Update a schedule
   */
  app.patch('/schedules/:id', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const body = await c.req.json()

      // Validate function exists if execution is being changed to 'function' or function name is being updated
      if (body.execution === 'function' || (body.function && body.execution !== 'agent')) {
        const functionName = body.function
        if (functionName && !functionRegistry.has(functionName)) {
          return c.json(
            {
              error: `Unknown function: ${functionName}`,
              availableFunctions: functionRegistry.list().map((f) => f.name),
            },
            400
          )
        }
      }

      const { updateSchedule } = await import('./db/queries/schedules')

      const updated = await updateSchedule(scheduleId, body)

      if (!updated) {
        return c.json({ error: 'Schedule not found' }, 404)
      }

      return c.json({ schedule: updated })
    } catch (error) {
      log(`Error updating schedule: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * DELETE /schedules/:id
   * Delete a schedule
   */
  app.delete('/schedules/:id', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const { deleteSchedule } = await import('./db/queries/schedules')
      const deleted = await deleteSchedule(scheduleId)

      if (!deleted) {
        return c.json({ error: 'Schedule not found' }, 404)
      }

      return c.json({ success: true })
    } catch (error) {
      log(`Error deleting schedule: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /schedules/:id
   * Get a single schedule by ID
   */
  app.get('/schedules/:id', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const { getSchedule } = await import('./db/queries/schedules')
      const schedule = getSchedule(scheduleId)

      if (!schedule) {
        return c.json({ error: 'Schedule not found' }, 404)
      }

      return c.json({ schedule })
    } catch (error) {
      log(`Error fetching schedule: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /schedules/:id/runs
   * Get execution history for a schedule
   */
  app.get('/schedules/:id/runs', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const { listScheduleRunsForSchedule } = await import('./db/queries/schedule-runs')
      const runs = listScheduleRunsForSchedule(scheduleId)

      return c.json({ runs })
    } catch (error) {
      log(`Error fetching schedule runs: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * POST /schedules/:id/run
   * Manually trigger a schedule execution
   */
  app.post('/schedules/:id/run', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const { getSchedule } = await import('./db/queries/schedules')
      const schedule = getSchedule(scheduleId)

      if (!schedule) {
        return c.json({ error: 'Schedule not found' }, 404)
      }

      // Execute schedule asynchronously with triggeredBy='manual'
      scheduleExecutor
        .executeSchedule(schedule, { triggeredBy: 'manual' })
        .then(() => {
          log(`Manual execution completed for schedule: ${schedule.name}`)
        })
        .catch((error) => {
          console.error(`Manual execution failed for schedule ${schedule.name}:`, error)
        })

      return c.json({ success: true, message: 'Schedule execution started' })
    } catch (error) {
      log(`Error triggering schedule: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /schedules/:id/statistics
   * Get run statistics for a schedule
   */
  app.get('/schedules/:id/statistics', async (c) => {
    const scheduleId = c.req.param('id')
    if (!scheduleId) {
      return c.text('Missing schedule ID', 400)
    }

    try {
      const { getRunStatistics } = await import('./db/queries/schedule-runs')
      const stats = getRunStatistics(scheduleId)

      return c.json({ statistics: stats })
    } catch (error) {
      log(`Error fetching schedule statistics: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /api/scheduler/functions
   * List available scheduled functions
   */
  app.get('/api/scheduler/functions', (c) => {
    const functions = functionRegistry.list().map((fn) => ({
      name: fn.name,
      description: fn.description,
      configSchema: fn.configSchema,
    }))

    return c.json({ functions })
  })

  // ============================================================
  // Task Endpoints
  // ============================================================

  /**
   * POST /tasks
   * Create a new task
   */
  app.post('/tasks', async (c) => {
    try {
      const body = await c.req.json()
      const {
        title,
        description,
        status,
        source,
        sourceId,
        priority,
        dueAt,
        scheduledAt,
        project,
        tags,
        threadId,
        agentActionable,
      } = body

      // Validate required fields
      if (!title) {
        return c.json({ error: 'Missing required field: title' }, 400)
      }

      const { createTask } = await import('./db/queries/tasks')
      const task = await createTask({
        title,
        description,
        status,
        source,
        sourceId,
        priority,
        dueAt: dueAt ? new Date(dueAt) : undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
        project,
        tags,
        threadId,
        agentActionable,
      })

      return c.json({ task }, 201)
    } catch (error) {
      log(`Error creating task: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * PATCH /tasks/:id
   * Update a task
   */
  app.patch('/tasks/:id', async (c) => {
    const taskId = c.req.param('id')
    if (!taskId) {
      return c.text('Missing task ID', 400)
    }

    try {
      const body = await c.req.json()
      const {
        title,
        description,
        status,
        priority,
        dueAt,
        scheduledAt,
        project,
        tags,
        threadId,
        agentActionable,
      } = body

      // Use updateTaskWithWriteBack for Obsidian bidirectional sync
      const { updateTaskWithWriteBack } = await import('./services/task-service')
      const task = await updateTaskWithWriteBack(taskId, {
        title,
        description,
        status,
        priority,
        dueAt: dueAt !== undefined ? (dueAt ? new Date(dueAt) : null) : undefined,
        scheduledAt:
          scheduledAt !== undefined ? (scheduledAt ? new Date(scheduledAt) : null) : undefined,
        project,
        tags,
        threadId,
        agentActionable,
      })

      if (!task) {
        return c.json({ error: 'Task not found' }, 404)
      }

      return c.json({ task })
    } catch (error) {
      log(`Error updating task: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * DELETE /tasks/:id
   * Delete a task
   */
  app.delete('/tasks/:id', async (c) => {
    const taskId = c.req.param('id')
    if (!taskId) {
      return c.text('Missing task ID', 400)
    }

    try {
      const { deleteTask } = await import('./db/queries/tasks')
      const deleted = await deleteTask(taskId)

      if (!deleted) {
        return c.json({ error: 'Task not found' }, 404)
      }

      return c.json({ success: true })
    } catch (error) {
      log(`Error deleting task: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * POST /tasks/:id/reorder
   * Reorder a task in the manual sort order
   *
   * Uses fractional indexing (like Linear) to position tasks between others
   * without needing to reindex.
   */
  app.post('/tasks/:id/reorder', async (c) => {
    const taskId = c.req.param('id')
    if (!taskId) {
      return c.text('Missing task ID', 400)
    }

    try {
      const body = await c.req.json()
      const { afterTaskId, beforeTaskId } = body

      const { reorderTask } = await import('./db/queries/tasks')
      const task = await reorderTask({
        taskId,
        afterTaskId: afterTaskId ?? null,
        beforeTaskId: beforeTaskId ?? null,
      })

      if (!task) {
        return c.json({ error: 'Task not found' }, 404)
      }

      return c.json({ task })
    } catch (error) {
      log(`Error reordering task: ${error}`)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  // ============================================================
  // Topology Endpoint
  // ============================================================

  /**
   * GET /topology
   * Get topology data (hub stats, connections, metrics)
   */
  app.get('/topology', async (c) => {
    try {
      const { getTopology } = await import('./topology')
      const topology = getTopology(streams, serverStartTime)
      return c.json(topology)
    } catch (error) {
      log(`Error fetching topology: ${error}`)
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

  // Sync schedule files from .remy/schedules/ to database
  const schedulesDir = getDefaultSchedulesDir()
  try {
    const syncResult = await syncSchedulesToDatabase(db, {
      schedulesDir,
      disableOrphans: false, // Don't disable orphans by default
      verbose,
    })

    if (syncResult.created > 0 || syncResult.updated > 0) {
      console.log(
        `[server] Synced schedules from ${schedulesDir}: ` +
          `${syncResult.created} created, ${syncResult.updated} updated`
      )
    } else if (verbose) {
      console.log(`[server] No schedule changes from ${schedulesDir}`)
    }
  } catch (error) {
    // Don't fail startup if sync fails - just log warning
    console.warn(`[server] Failed to sync schedules from ${schedulesDir}:`, error)
  }

  // Start scheduler for cron-based workflows
  scheduler.start()
  if (verbose) {
    console.log(`[server] Scheduler started (poll interval: 5s)`)
  }

  // Start periodic heartbeat timeout check (every 30 seconds)
  const heartbeatCheckInterval = setInterval(async () => {
    const timedOut = await checkWorkerTimeouts()
    if (timedOut.length > 0) {
      log(`Marked ${timedOut.length} worker(s) offline due to heartbeat timeout`)
      // Refresh tools when workers go offline
      await refreshTools()
    }
  }, 30_000)

  return {
    port,
    hostname,
    server,
    streams,
    approvalManager,
    async stop() {
      log('Stopping server...')
      scheduler.stop()
      clearInterval(heartbeatCheckInterval)
      server.stop()
    },
  }
}

/**
 * Handle worker events (internal - complexity hidden)
 */
async function handleWorkerEvent(
  db: HubDatabase,
  streams: StreamManager,
  workerId: string,
  event: WorkerEvent,
  onWorkerRegistered?: () => Promise<void>
): Promise<void> {
  switch (event.type) {
    case 'register': {
      // Update worker registration in database
      const secretHash = event.secretHash || 'placeholder'
      const now = new Date().toISOString()

      try {
        // Check if worker already exists
        const existing = db.select().from(workers).where(eq(workers.id, workerId)).get()

        db.transaction((tx) => {
          if (existing) {
            // Build old state for update event
            const oldWorkerState: WorkerState = {
              id: existing.id,
              name: existing.name,
              secret_hash: existing.secret_hash,
              platform: existing.platform,
              capabilities: existing.capabilities,
              tools: existing.tools,
              status: existing.status,
              last_heartbeat: existing.last_heartbeat,
              created_at: existing.created_at,
            }

            // Update existing worker
            tx.update(workers)
              .set({
                platform: event.platform ? JSON.stringify(event.platform) : null,
                capabilities: event.capabilities ? JSON.stringify(event.capabilities) : null,
                tools: event.tools ? JSON.stringify(event.tools) : null,
                status: 'online',
                last_heartbeat: now,
              })
              .where(eq(workers.id, workerId))
              .run()

            // Create State Protocol update event
            const newWorkerState: WorkerState = {
              ...oldWorkerState,
              platform: event.platform ? JSON.stringify(event.platform) : null,
              capabilities: event.capabilities ? JSON.stringify(event.capabilities) : null,
              tools: event.tools ? JSON.stringify(event.tools) : null,
              status: 'online',
              last_heartbeat: now,
            }

            const stateEvent = stateSchema.workers.update({
              value: newWorkerState,
              oldValue: oldWorkerState,
            })

            tx.insert(outbox)
              .values({
                stream_name: STATE_STREAM,
                event_json: JSON.stringify(stateEvent),
              })
              .run()
          } else {
            // Register new worker
            const workerData = {
              id: workerId,
              name: null,
              secret_hash: secretHash,
              platform: event.platform ? JSON.stringify(event.platform) : null,
              capabilities: event.capabilities ? JSON.stringify(event.capabilities) : null,
              tools: event.tools ? JSON.stringify(event.tools) : null,
              status: 'online',
              last_heartbeat: now,
              created_at: now,
            }

            tx.insert(workers).values(workerData).run()

            // Create State Protocol insert event
            const workerState: WorkerState = {
              id: workerData.id,
              name: workerData.name,
              secret_hash: workerData.secret_hash,
              platform: workerData.platform,
              capabilities: workerData.capabilities,
              tools: workerData.tools,
              status: workerData.status,
              last_heartbeat: workerData.last_heartbeat,
              created_at: workerData.created_at,
            }

            const stateEvent = stateSchema.workers.insert({
              value: workerState,
            })

            tx.insert(outbox)
              .values({
                stream_name: STATE_STREAM,
                event_json: JSON.stringify(stateEvent),
              })
              .run()
          }
        })
      } catch (err) {
        console.error('Worker registration error:', err)
        throw err
      }

      // Refresh worker tools after successful registration
      if (onWorkerRegistered) {
        await onWorkerRegistered()
      }
      break
    }

    case 'heartbeat': {
      // Update worker heartbeat
      const now = new Date().toISOString()
      db.update(workers)
        .set({
          status: 'online',
          last_heartbeat: now,
        })
        .where(eq(workers.id, workerId))
        .run()
      break
    }

    case 'tool.result': {
      // CRITICAL: Resolve the pending promise in executeOnWorker
      // Without this, tool calls will always timeout!
      handleWorkerResult(event)

      // Update tool call with result
      const now = new Date().toISOString()

      // Get existing tool call for State Protocol event
      const existingToolCall = db
        .select()
        .from(toolCalls)
        .where(eq(toolCalls.id, event.callId))
        .get()

      if (existingToolCall) {
        const oldToolCallState: ToolCallState = {
          id: existingToolCall.id,
          thread_id: existingToolCall.thread_id,
          tool: existingToolCall.tool,
          arguments: existingToolCall.arguments,
          worker_id: existingToolCall.worker_id,
          status: existingToolCall.status,
          result: existingToolCall.result,
          error: existingToolCall.error,
          started_at: existingToolCall.started_at,
          completed_at: existingToolCall.completed_at,
          created_at: existingToolCall.created_at,
        }

        db.transaction((tx) => {
          tx.update(toolCalls)
            .set({
              status: event.error ? 'failed' : 'completed',
              result: event.result ? JSON.stringify(event.result) : null,
              error: event.error ? JSON.stringify(event.error) : null,
              completed_at: now,
            })
            .where(eq(toolCalls.id, event.callId))
            .run()

          // Create State Protocol update event
          const newToolCallState: ToolCallState = {
            ...oldToolCallState,
            status: event.error ? 'failed' : 'completed',
            result: event.result ? JSON.stringify(event.result) : null,
            error: event.error ? JSON.stringify(event.error) : null,
            completed_at: now,
          }

          const stateEvent = stateSchema.toolCalls.update({
            value: newToolCallState,
            oldValue: oldToolCallState,
          })

          tx.insert(outbox)
            .values({
              stream_name: STATE_STREAM,
              event_json: JSON.stringify(stateEvent),
            })
            .run()
        })

        // Notify clients about tool completion
        const threadId = existingToolCall.thread_id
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
 * Convert Remy messages to AI SDK CoreMessage format
 *
 * AI SDK 6 uses CoreMessage[] for multi-turn conversations.
 * This maps our Message type (user/assistant/system roles) to CoreMessage.
 */
function messagesToCoreMessages(messages: Message[]): CoreMessage[] {
  return messages
    .filter((msg) => msg.content.trim() !== '') // Filter out empty messages
    .map((msg) => ({
      role: msg.role as 'user' | 'assistant' | 'system',
      content: msg.content,
    }))
}

/**
 * Handle client commands (internal - complexity hidden)
 * Returns data for commands that need to send back results
 */
async function handleClientCommand(
  _db: HubDatabase,
  streams: StreamManager,
  approvalManager: ApprovalManager,
  agentConfig: ReturnType<typeof createHubAgent> | null,
  workerTools: Awaited<ReturnType<typeof createWorkerTools>>,
  clientId: string,
  command: ClientCommand,
  runEffect: <A, E>(effect: Effect.Effect<A, E>) => Promise<A>
): Promise<unknown> {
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

        // Trigger async title generation for threads without titles
        // This is fire-and-forget to avoid blocking message processing
        const currentThread = getThread(threadId)
        if (currentThread && !currentThread.title) {
          // Thread has no title - generate one asynchronously
          generateThreadTitle(content)
            .then(async (title) => {
              await updateThread(threadId, { title, isTitleGenerated: true })
              console.log(`[DEBUG] Generated title for thread ${threadId}: ${title}`)

              // Broadcast the rename to all subscribed clients
              const subscribedClients = await getClientsForThread(threadId)
              for (const subscribedClientId of subscribedClients) {
                streams.publish('client', subscribedClientId, {
                  type: 'thread.renamed',
                  threadId,
                  title,
                })
              }
            })
            .catch((err) => {
              console.error(`[title-gen] Failed to generate title for thread ${threadId}:`, err)
            })
        }

        // Trigger AI SDK agent for LLM processing (async execution)
        if (agentConfig) {
          console.log('[DEBUG] Triggering AI SDK agent for thread:', threadId)

          // Fetch full conversation history for multi-turn support
          const conversationHistory = listMessages(threadId)
          let coreMessages = messagesToCoreMessages(conversationHistory)
          console.log(`[DEBUG] Loaded ${coreMessages.length} messages from conversation history`)

          // Parse task mentions from content and inject task context if found
          let taskContext = ''
          if (content.includes('@task[')) {
            const parsed = parseTaskMentions(content)
            taskContext = formatTaskContext(parsed.tasks)

            if (taskContext) {
              console.log(
                `[DEBUG] Parsed ${parsed.tasks.length} task mention(s), injecting context`
              )
              // Prepend task context as a system message
              coreMessages = [{ role: 'system' as const, content: taskContext }, ...coreMessages]
            }
          }

          // Run asynchronously without blocking the command response
          // Wrap in Effect for distributed tracing
          const conversationEffect = Effect.gen(function* () {
            yield* Effect.annotateCurrentSpan('threadId', threadId)
            yield* Effect.annotateCurrentSpan('clientId', clientId)
            yield* Effect.annotateCurrentSpan('messageCount', coreMessages.length)
            yield* Effect.annotateCurrentSpan('toolCount', Object.keys(workerTools).length)
            if (taskContext) {
              yield* Effect.annotateCurrentSpan('taskMentionsInjected', true)
            }

            const result = yield* Effect.tryPromise({
              try: () =>
                runAgentConversation(
                  agentConfig,
                  coreMessages,
                  { threadId, clientId },
                  streams,
                  workerTools
                ),
              catch: (error) => (error instanceof Error ? error : new Error(String(error))),
            })

            yield* Effect.annotateCurrentSpan('responseLength', result.text.length)
            yield* Effect.annotateCurrentSpan('finishReason', result.finishReason ?? 'unknown')

            return result
          }).pipe(Effect.withSpan('agent.conversation'))

          runEffect(conversationEffect).catch((error) => {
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
      await updateThread(command.threadId, {
        title: command.title,
        isTitleGenerated: false, // User manually set this title
      })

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

    case 'thread.create': {
      console.log('[DEBUG] Handling thread.create command:', command)
      const thread = await createThread({
        id: command.id,
        sourceType: 'user',
        sourceId: clientId,
        title: command.title,
      })

      // Publish thread.created event to client
      streams.publish('client', clientId, {
        type: 'thread.created',
        thread,
      })

      // Return thread data so client can navigate to it
      return { thread }
    }

    case 'settings.get': {
      console.log('[DEBUG] Handling settings.get command:', command)
      // Note: Settings queries will be implemented in parallel task
      // For now, this is a placeholder that will be filled when settings.ts is available
      const { getSetting } = await import('./db/queries/settings')
      const setting = await getSetting(command.key)

      return { value: setting?.value ?? null }
    }

    case 'settings.update': {
      console.log('[DEBUG] Handling settings.update command:', command)
      const { setSetting } = await import('./db/queries/settings')
      await setSetting(command.key, command.value)

      return { success: true }
    }

    case 'settings.getToolDefaults': {
      console.log('[DEBUG] Handling settings.getToolDefaults command')
      const { getToolDefaults } = await import('./db/queries/settings')
      const toolDefaults = await getToolDefaults()

      return { toolDefaults: toolDefaults ?? {} }
    }

    case 'settings.updateToolDefaults': {
      console.log('[DEBUG] Handling settings.updateToolDefaults command:', command)
      const { setToolDefaults } = await import('./db/queries/settings')
      await setToolDefaults(command.toolDefaults)

      return { success: true }
    }

    case 'tools.list': {
      console.log('[DEBUG] Handling tools.list command:', command)

      // Get all available tools from workers
      const availableTools = getAvailableTools()

      // Get tool configuration (thread-specific or global defaults)
      let toolConfig: ToolConfig = {}

      if (command.threadId) {
        // Get thread's tool config
        const thread = getThread(command.threadId)
        if (thread && (thread as any).toolConfig) {
          toolConfig = (thread as any).toolConfig as ToolConfig
        } else {
          // Fall back to global defaults if thread doesn't have config
          const { getToolDefaults } = await import('./db/queries/settings')
          toolConfig = (await getToolDefaults()) ?? {}
        }
      } else {
        // Get global defaults
        const { getToolDefaults } = await import('./db/queries/settings')
        toolConfig = (await getToolDefaults()) ?? {}
      }

      // Map tools with their access levels
      const toolsWithAccess = availableTools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: tool.annotations,
        accessLevel: (toolConfig[tool.name] as ToolAccessLevel) ?? 'approval', // Default to 'approval'
      }))

      return { tools: toolsWithAccess }
    }

    case 'thread.updateToolConfig': {
      console.log('[DEBUG] Handling thread.updateToolConfig command:', command)

      // Update thread's tool configuration using existing updateThread function
      const updatedThread = await updateThread(command.threadId, {
        toolConfig: command.toolConfig,
      })

      if (!updatedThread) {
        throw new Error(`Thread not found: ${command.threadId}`)
      }

      console.log('[DEBUG] Thread tool config updated successfully')
      return { success: true }
    }
  }
}
