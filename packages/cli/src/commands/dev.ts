/**
 * Dev Command - Start all Remy components in one process
 *
 * This command starts:
 * 1. Hub server (Postgres database + SSE endpoints)
 * 2. Worker runtime (plugin loading + tool execution)
 * 3. Client TUI (terminal interface) - run separately with `bun client`
 *
 * Features:
 * - Single process for easy development
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Coordinated startup/teardown
 * - Direct sync between hub and clients via Zero Sync (Postgres + zero-cache)
 */

import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from '@remy/hub'
import { setApprovalsDatabase } from '@remy/hub/approval/queries'
import { createDrizzleDatabase } from '@remy/hub/db'
import { setMessagesDatabase } from '@remy/hub/db/queries/messages'
import { setScheduleRunsDatabase } from '@remy/hub/db/queries/schedule-runs'
import { setSchedulesDatabase } from '@remy/hub/db/queries/schedules'
import { setSettingsDatabase } from '@remy/hub/db/queries/settings'
import { setTasksDatabase } from '@remy/hub/db/queries/tasks'
import { setThreadsDatabase } from '@remy/hub/db/queries/threads'
import { setToolCallsDatabase } from '@remy/hub/db/queries/tool-calls'
import { setWorkersDatabase } from '@remy/hub/registry/workers'
import type { PluginConfigs } from '@remy/hub/scheduler'
import type { WorkerRuntime } from '@remy/worker'
import { Command } from 'commander'
import { createDevWorker } from './dev-worker'
import { loadPluginConfigs, getDefaultPluginsDir } from '../plugins/loader'

interface DevOptions {
  port?: string
  hubUrl?: string
  verbose?: boolean
  dataDir?: string
  inMemory?: boolean
  host?: string
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 7430
  const host = options.host ?? 'localhost'
  const hubUrl = options.hubUrl ?? `http://${host}:${port}`
  const verbose = options.verbose ?? false

  // Determine data directory for persistent storage
  const defaultDataDir = join(process.cwd(), '.data')
  const dataDir = options.inMemory ? undefined : (options.dataDir ?? defaultDataDir)

  console.log('🚀 Starting Remy in development mode...\n')

  // Track components for graceful shutdown
  let hubServer: Awaited<ReturnType<typeof createServer>> | null = null
  let workerRuntime: WorkerRuntime | null = null
  let isShuttingDown = false

  /**
   * Graceful shutdown handler
   */
  const shutdown = async (signal: string) => {
    if (isShuttingDown) {
      console.log('⚠️  Forced shutdown...')
      process.exit(1)
    }

    isShuttingDown = true
    console.log(`\n📡 Received ${signal}, shutting down gracefully...`)

    try {
      // Stop worker first (so it can finish active tool calls)
      if (workerRuntime) {
        console.log('🔧 Stopping worker...')
        await workerRuntime.stop()
        console.log('✅ Worker stopped')
      }

      // Then stop hub
      if (hubServer) {
        console.log('🏢 Stopping hub...')
        await hubServer.stop()
        console.log('✅ Hub stopped')
      }

      console.log('👋 Goodbye!\n')
      process.exit(0)
    } catch (error) {
      console.error('❌ Error during shutdown:', error)
      process.exit(1)
    }
  }

  // Setup signal handlers
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))

  try {
    // Create data directory if using persistent storage
    if (dataDir) {
      if (!existsSync(dataDir)) {
        mkdirSync(dataDir, { recursive: true })
      }
      console.log(`📁 Using persistent storage at ${dataDir}`)
    } else {
      console.log('💾 Using in-memory database (data will not persist)')
    }

    // 1. Initialize Drizzle database (Postgres via DATABASE_URL)
    console.log('🗄️  Initializing Drizzle database...')
    if (!process.env.DATABASE_URL) {
      throw new Error(
        'DATABASE_URL environment variable is required. Set it to your Postgres connection string.'
      )
    }
    // Note: Schema should be pushed via `bun run db:push` before starting
    const drizzleDb = createDrizzleDatabase()
    setThreadsDatabase(drizzleDb)
    setMessagesDatabase(drizzleDb)
    console.log('✅ Drizzle database initialized')

    // 2. Set up remaining database dependencies
    setToolCallsDatabase(drizzleDb)
    setApprovalsDatabase(drizzleDb)
    setWorkersDatabase(drizzleDb)
    setSchedulesDatabase(drizzleDb)
    setScheduleRunsDatabase(drizzleDb)
    setTasksDatabase(drizzleDb)
    setSettingsDatabase(drizzleDb)
    console.log('✅ All database modules initialized')

    // 3. Load plugin configs for scheduled functions
    console.log('🔌 Loading plugin configurations...')
    const pluginsDir = getDefaultPluginsDir()
    const pluginConfigs: PluginConfigs = {}

    try {
      const configs = await loadPluginConfigs(pluginsDir)
      for (const config of configs) {
        // Map plugin configs to the hub's PluginConfigs format
        if (config.key === 'obsidian' && config.config) {
          pluginConfigs.obsidian = config.config as unknown as PluginConfigs['obsidian']
          console.log(`✅ Loaded obsidian config from ${config.sourcePath}`)
        }
        // Add more plugin mappings here as needed
      }
    } catch (error) {
      console.warn(`⚠️  Failed to load plugin configs from ${pluginsDir}:`, error)
    }

    // 4. Start Hub Server
    console.log('🏢 Starting hub server...')

    hubServer = await createServer({
      db: drizzleDb,
      port,
      hostname: host,
      verbose,
      pluginConfigs,
    })
    console.log(`✅ Hub server running on http://${host}:${port}\n`)

    // 5. Start Worker Runtime with dev defaults
    console.log('🔧 Starting worker...')
    workerRuntime = await createDevWorker({
      workerId: process.env.REMY_WORKER_ID ?? `dev-worker-${Date.now()}`,
      hubUrl: hubUrl,
      workerSecret: process.env.REMY_WORKER_SECRET ?? 'dev-secret-change-in-production',
      rootPath: process.cwd(),
      allowWrite: true,
    })
    await workerRuntime.start()
    console.log(`✅ Worker started with ${workerRuntime.getStats().toolCount} tools\n`)

    // 6. Client TUI - run separately with `bun client`

    console.log('━'.repeat(50))
    console.log('✨ Remy is ready!')
    console.log('━'.repeat(50))
    console.log(`Hub:      http://${host}:${port}`)
    console.log(`Worker:   Connected (${workerRuntime.getStats().toolCount} tools)`)
    console.log('━'.repeat(50))
    console.log('\nRun `bun client` in another terminal to start the TUI')
    console.log('Press Ctrl+C to stop\n')

    // Keep process alive
    await new Promise(() => {}) // Never resolves
  } catch (error) {
    console.error('❌ Failed to start dev mode:', error)

    // Clean up on error
    if (workerRuntime) {
      await workerRuntime.stop().catch(console.error)
    }
    if (hubServer) {
      await hubServer.stop().catch(console.error)
    }

    process.exit(1)
  }
}

/**
 * Dev command definition
 */
export const devCommand = new Command('dev')
  .description('Start all Remy services in development mode (hub, worker)')
  .option('-p, --port <port>', 'Hub server port', '7430')
  .option('--hub-url <url>', 'Hub URL for worker connection')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .option('--data-dir <path>', 'Directory for persistent database storage', '.data')
  .option('--in-memory', 'Use in-memory database (no persistence)', false)
  .option('--host <host>', 'Host to bind servers to', '0.0.0.0')
  .action(startDev)
