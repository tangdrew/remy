/**
 * Worker Runtime - Orchestrates worker lifecycle and operations
 *
 * The runtime:
 * 1. Loads configuration (YAML + env vars)
 * 2. Loads and registers plugins
 * 3. Connects to hub via SSE
 * 4. Registers worker capabilities with hub
 * 5. Handles commands (tool.call, tool.cancel)
 * 6. Sends periodic heartbeats (every 30s)
 * 7. Handles graceful shutdown (SIGINT/SIGTERM)
 */

import os from 'node:os'
import type { ToolPlugin } from '@remy/core'
import type { WorkerCommand, WorkerEvent } from '@remy/core/protocol'
import { isToolCallCommand, isToolCancelCommand } from '@remy/core/protocol'
import { createTracingLayerFromEnv, type TraceContext } from '@remy/core/tracing'
import { Effect } from 'effect'

import { loadConfig, type WorkerConfig } from './config'
import { loadPlugins } from './plugins/loader'
import { PluginRegistry } from './plugins/registry'
import { getPluginsDir, loadUserPlugins } from './plugins/user-loader'
import { HubConnection } from './stream/connection'

/**
 * Options for configuring WorkerRuntime
 */
export interface WorkerRuntimeOptions {
  /** Override config file/env configuration */
  config?: Partial<WorkerConfig>
  /** Pre-loaded plugins (skip dynamic loading) */
  plugins?: ToolPlugin[]
}

/**
 * Active tool call tracking
 */
interface ActiveToolCall {
  callId: string
  tool: string
  controller: AbortController
  promise: Promise<void>
  /** Trace context from hub for distributed tracing */
  traceContext?: TraceContext
}

/**
 * Runtime state
 */
type RuntimeState = 'stopped' | 'starting' | 'running' | 'stopping'

/**
 * Worker runtime that orchestrates all components
 *
 * Design: Deep module with simple interface
 * - Simple: start(), stop()
 * - Deep: handles config, plugins, connection, commands, heartbeats, shutdown
 */
export class WorkerRuntime {
  private state: RuntimeState = 'stopped'
  private config: WorkerConfig | null = null
  private registry: PluginRegistry | null = null
  private connection: HubConnection | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private activeToolCalls = new Map<string, ActiveToolCall>()
  private shutdownHandlers: (() => void)[] = []
  private tracingLayer = createTracingLayerFromEnv('remy-worker')

  constructor(private options?: WorkerRuntimeOptions) {}

  /** Run an Effect with tracing */
  private runEffect<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
    return Effect.runPromise(effect.pipe(Effect.provide(this.tracingLayer)))
  }

  /**
   * Start the worker runtime
   *
   * This orchestrates the entire startup sequence:
   * 1. Load config
   * 2. Load plugins
   * 3. Connect to hub
   * 4. Register with hub
   * 5. Start heartbeats
   * 6. Setup shutdown handlers
   *
   * @throws {Error} If startup fails at any stage
   */
  async start(): Promise<void> {
    if (this.state !== 'stopped') {
      throw new Error(`Cannot start from state: ${this.state}`)
    }

    this.state = 'starting'

    try {
      // 1. Load configuration
      console.log('[Runtime] Loading configuration...')

      // If we have all required config from options, skip loading from file/env
      const providedConfig = this.options?.config
      if (providedConfig?.workerId && providedConfig?.hubUrl && providedConfig?.workerSecret) {
        // Use provided config directly with defaults for missing optional fields
        this.config = {
          hubUrl: providedConfig.hubUrl,
          workerId: providedConfig.workerId,
          workerSecret: providedConfig.workerSecret,
          plugins: providedConfig.plugins ?? [],
        }
      } else {
        // Load from file/env and merge with provided config
        const baseConfig = loadConfig()
        this.config = {
          ...baseConfig,
          ...providedConfig,
        }
      }
      console.log(`[Runtime] Loaded config for worker: ${this.config.workerId}`)

      // 2. Load and register plugins
      this.registry = new PluginRegistry()

      // Use provided plugins or load from config
      if (this.options?.plugins) {
        console.log(`[Runtime] Using ${this.options.plugins.length} pre-loaded plugin(s)...`)
        for (const plugin of this.options.plugins) {
          this.registry.register(plugin)
        }
      } else {
        // Load plugins from worker.yaml config
        if (this.config.plugins.length > 0) {
          console.log(`[Runtime] Loading ${this.config.plugins.length} plugin(s) from config...`)
          const plugins = await loadPlugins(this.config.plugins)
          for (const plugin of plugins) {
            this.registry.register(plugin)
          }
        }

        // Load user plugins from REMY_DIR/plugins/ if configured
        const pluginsDir = getPluginsDir(this.config.remyDir)
        if (pluginsDir) {
          console.log(`[Runtime] Loading user plugins from: ${pluginsDir}`)
          const userPlugins = await loadUserPlugins(pluginsDir)
          for (const plugin of userPlugins) {
            this.registry.register(plugin)
          }
        }
      }

      console.log(
        `[Runtime] Registered ${this.registry.size} plugin(s) with ${this.registry.toolCount} tool(s)`
      )

      // 3. Connect to hub
      console.log(`[Runtime] Connecting to hub: ${this.config.hubUrl}`)
      this.connection = new HubConnection({
        hubUrl: this.config.hubUrl,
        workerId: this.config.workerId,
        workerSecret: this.config.workerSecret,
        onCommand: this.handleCommand.bind(this),
        onError: this.handleConnectionError.bind(this),
      })

      await this.connection.connect()
      console.log('[Runtime] Connected to hub')

      // 4. Register worker capabilities
      console.log('[Runtime] Registering worker with hub...')
      await this.sendRegistration()
      console.log('[Runtime] Worker registered successfully')

      // 5. Start heartbeat timer (every 30 seconds)
      this.heartbeatTimer = setInterval(() => {
        this.sendHeartbeat().catch((error) => {
          console.error('[Runtime] Failed to send heartbeat:', error)
        })
      }, 30_000)

      // 6. Setup graceful shutdown
      this.setupShutdownHandlers()

      this.state = 'running'
      console.log('[Runtime] Worker runtime started successfully')
    } catch (error) {
      this.state = 'stopped'

      // Clean up any partial initialization
      await this.cleanup()

      throw error
    }
  }

  /**
   * Stop the worker runtime
   *
   * Gracefully shuts down:
   * 1. Stop accepting new commands
   * 2. Wait for active tool calls to complete
   * 3. Stop heartbeats
   * 4. Disconnect from hub
   * 5. Destroy plugins
   */
  async stop(): Promise<void> {
    if (this.state !== 'running') {
      console.warn(`[Runtime] Cannot stop from state: ${this.state}`)
      return
    }

    console.log('[Runtime] Stopping worker runtime...')
    this.state = 'stopping'

    try {
      // 1. Wait for active tool calls to complete (with timeout)
      if (this.activeToolCalls.size > 0) {
        console.log(`[Runtime] Waiting for ${this.activeToolCalls.size} active tool call(s)...`)

        const timeout = new Promise((resolve) => setTimeout(resolve, 10_000))
        const activePromises = Array.from(this.activeToolCalls.values()).map((call) => call.promise)

        await Promise.race([Promise.all(activePromises), timeout])

        if (this.activeToolCalls.size > 0) {
          console.warn(
            `[Runtime] Timed out waiting for ${this.activeToolCalls.size} tool call(s), cancelling...`
          )
          // Cancel remaining calls
          for (const call of this.activeToolCalls.values()) {
            call.controller.abort()
          }
        }
      }

      // 2. Clean up resources
      await this.cleanup()

      this.state = 'stopped'
      console.log('[Runtime] Worker runtime stopped')
    } catch (error) {
      console.error('[Runtime] Error during shutdown:', error)
      this.state = 'stopped'
      throw error
    }
  }

  /**
   * Get current runtime state
   */
  getState(): RuntimeState {
    return this.state
  }

  /**
   * Get runtime statistics
   */
  getStats() {
    return {
      state: this.state,
      workerId: this.config?.workerId ?? null,
      connected: this.connection?.isConnected ?? false,
      pluginCount: this.registry?.size ?? 0,
      toolCount: this.registry?.toolCount ?? 0,
      activeToolCalls: this.activeToolCalls.size,
    }
  }

  /**
   * Send registration event to hub
   */
  private async sendRegistration(): Promise<void> {
    if (!this.connection || !this.config || !this.registry) {
      throw new Error('Cannot register: not fully initialized')
    }

    const event: WorkerEvent = {
      type: 'register',
      workerId: this.config.workerId,
      name: os.hostname(), // Use hostname as default display name
      tools: this.registry.getAllTools(),
      capabilities: this.getCapabilities(),
      platform: {
        os: process.platform,
        arch: process.arch,
        version: process.version,
        hostname: os.hostname(),
      },
    }

    await this.connection.send(event)
  }

  /**
   * Get worker capabilities based on platform and available plugins
   */
  private getCapabilities(): string[] {
    const caps: string[] = []

    // Platform capabilities
    if (process.platform === 'darwin') caps.push('macos')
    if (process.platform === 'linux') caps.push('linux')
    if (process.platform === 'win32') caps.push('windows')

    // Plugin-based capabilities
    if (this.registry?.getPlugin('fs')) caps.push('filesystem')
    if (this.registry?.getPlugin('shell')) caps.push('shell')

    return caps
  }

  /**
   * Send heartbeat event to hub
   */
  private async sendHeartbeat(): Promise<void> {
    if (!this.connection || this.state !== 'running') {
      return
    }

    const event: WorkerEvent = {
      type: 'heartbeat',
      timestamp: new Date().toISOString(),
    }

    await this.connection.send(event)
  }

  /**
   * Handle incoming command from hub
   */
  private handleCommand(command: WorkerCommand): void {
    if (this.state !== 'running') {
      console.warn(`[Runtime] Ignoring command in state: ${this.state}`)
      return
    }

    if (isToolCallCommand(command)) {
      this.handleToolCall(command)
    } else if (isToolCancelCommand(command)) {
      this.handleToolCancel(command)
    } else {
      console.warn('[Runtime] Unknown command type:', (command as { type?: string }).type)
    }
  }

  /**
   * Handle tool.call command
   */
  private handleToolCall(command: {
    type: 'tool.call'
    callId: string
    partId?: string // Part ID for result submission (from poll-tasks)
    tool: string
    arguments: unknown
    /** Trace context from hub for distributed tracing */
    traceContext?: TraceContext
  }): void {
    const { callId, partId, tool, arguments: args, traceContext } = command

    // Create abort controller for cancellation support
    const controller = new AbortController()

    // Execute tool call asynchronously with trace context
    // Pass partId for result submission (falls back to callId for backwards compatibility)
    const promise = this.executeToolCall(
      callId,
      partId || callId,
      tool,
      args,
      controller.signal,
      traceContext
    )

    // Track active call
    this.activeToolCalls.set(callId, {
      callId,
      tool,
      controller,
      promise,
      traceContext,
    })

    // Clean up when done
    promise.finally(() => {
      this.activeToolCalls.delete(callId)
    })
  }

  /**
   * Handle tool.cancel command
   */
  private handleToolCancel(command: { type: 'tool.cancel'; callId: string }): void {
    const { callId } = command
    const activeCall = this.activeToolCalls.get(callId)

    if (activeCall) {
      console.log(`[Runtime] Cancelling tool call: ${callId}`)
      activeCall.controller.abort()
    } else {
      console.warn(`[Runtime] Cannot cancel unknown tool call: ${callId}`)
    }
  }

  /**
   * Execute a tool call and send result
   */
  private async executeToolCall(
    callId: string,
    partId: string, // Part ID for result submission
    tool: string,
    args: unknown,
    signal: AbortSignal,
    _parentTraceContext?: TraceContext
  ): Promise<void> {
    if (!this.registry || !this.connection) {
      throw new Error('Cannot execute tool: not fully initialized')
    }

    // Wrap tool execution in Effect for distributed tracing
    const effect = Effect.gen(
      function* (this: WorkerRuntime) {
        yield* Effect.annotateCurrentSpan('callId', callId)
        yield* Effect.annotateCurrentSpan('tool', tool)
        yield* Effect.annotateCurrentSpan('workerId', this.config?.workerId ?? 'unknown')
        yield* Effect.log(`Executing tool call ${callId}: ${tool}`)

        // Check if already cancelled
        if (signal.aborted) {
          yield* Effect.fail(new Error('Tool call cancelled before execution'))
        }

        // Execute tool via registry
        const registry = this.registry
        if (!registry) {
          return yield* Effect.fail(new Error('Registry not initialized'))
        }
        const result = yield* Effect.tryPromise({
          try: () => registry.execute(tool, args),
          catch: (error) => (error instanceof Error ? error : new Error(String(error))),
        })

        // Check if cancelled during execution
        if (signal.aborted) {
          yield* Effect.fail(new Error('Tool call cancelled during execution'))
        }

        yield* Effect.annotateCurrentSpan('success', true)
        yield* Effect.log(`Tool call ${callId} completed successfully`)

        return result
      }.bind(this)
    ).pipe(Effect.withSpan(`tool.execute.${tool}`))

    try {
      const result = await this.runEffect(effect)

      // Send success result with partId for hub's submit-result endpoint
      const event: WorkerEvent = {
        type: 'tool.result',
        callId,
        partId, // Hub expects partId for database update
        result,
      }

      await this.connection.send(event)
    } catch (error) {
      // Send error result with partId for hub's submit-result endpoint
      const event: WorkerEvent = {
        type: 'tool.result',
        callId,
        partId, // Hub expects partId for database update
        error: {
          message: error instanceof Error ? error.message : String(error),
          code: 'EXECUTION_ERROR',
        },
      }

      await this.connection.send(event)
      console.error(`[Runtime] Tool call ${callId} failed:`, error)
    }
  }

  /**
   * Handle connection errors
   */
  private handleConnectionError(error: Error): void {
    console.error('[Runtime] Connection error:', error.message)
  }

  /**
   * Setup signal handlers for graceful shutdown
   */
  private setupShutdownHandlers(): void {
    const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM']

    for (const signal of signals) {
      const handler = () => {
        console.log(`\n[Runtime] Received ${signal}, shutting down gracefully...`)
        this.stop()
          .then(() => {
            process.exit(0)
          })
          .catch((error) => {
            console.error('[Runtime] Shutdown error:', error)
            process.exit(1)
          })
      }

      process.on(signal, handler)
      this.shutdownHandlers.push(() => process.off(signal, handler))
    }
  }

  /**
   * Clean up resources
   */
  private async cleanup(): Promise<void> {
    // Stop heartbeats
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }

    // Remove signal handlers
    for (const handler of this.shutdownHandlers) {
      handler()
    }
    this.shutdownHandlers = []

    // Disconnect from hub
    if (this.connection) {
      await this.connection.disconnect()
      this.connection = null
    }

    // Destroy plugins
    if (this.registry) {
      await this.registry.destroy()
      this.registry = null
    }

    this.config = null
    this.activeToolCalls.clear()
  }
}

/**
 * Helper function to start a worker with default configuration
 *
 * This is the recommended way to start a worker from a CLI or script.
 * It creates a runtime, starts it, and handles errors.
 *
 * @example
 * ```typescript
 * import { startWorker } from '@remy/worker'
 *
 * await startWorker()
 * ```
 */
export async function startWorker(): Promise<WorkerRuntime> {
  const runtime = new WorkerRuntime()

  try {
    await runtime.start()
    return runtime
  } catch (error) {
    console.error('Failed to start worker:', error)
    throw error
  }
}
