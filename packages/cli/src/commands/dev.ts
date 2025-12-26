/**
 * Dev Command - Start all Remy components in one process
 *
 * This command starts:
 * 1. Durable Streams server (real-time state sync on port 4437)
 * 2. Hub server (database + SSE endpoints)
 * 3. Worker runtime (plugin loading + tool execution)
 * 4. Client TUI (terminal interface) - run separately with `bun client`
 *
 * Features:
 * - Single process for easy development
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Coordinated startup/teardown
 * - Direct sync between hub and clients via Durable Streams
 */

import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from '@remy/hub'
import { createDrizzleDatabase } from '@remy/hub/db'
import { runMigrations } from '@remy/hub/db/drizzle-migrate'
import { setThreadsDatabase } from '@remy/hub/db/queries/threads'
import { setMessagesDatabase } from '@remy/hub/db/queries/messages'
import { setToolCallsDatabase } from '@remy/hub/db/queries/tool-calls'
import { setApprovalsDatabase } from '@remy/hub/approval/queries'
import { setWorkersDatabase } from '@remy/hub/registry/workers'
import { startStreamServer, OutboxPublisher, type StreamServer } from '@remy/hub/streams'
import { WorkerRuntime } from '@remy/worker'
import { Command } from 'commander'

interface DevOptions {
  port?: string
  streamPort?: string
  hubUrl?: string
  verbose?: boolean
  dataDir?: string
  inMemory?: boolean
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 3000
  const streamPort = options.streamPort ? parseInt(options.streamPort, 10) : 4437
  const hubUrl = options.hubUrl ?? `http://localhost:${port}`
  const verbose = options.verbose ?? false

  // Determine data directory for persistent storage
  const defaultDataDir = join(process.cwd(), '.data')
  const dataDir = options.inMemory ? undefined : (options.dataDir ?? defaultDataDir)

  console.log('🚀 Starting Remy in development mode...\n')

  // Track components for graceful shutdown
  let streamServer: StreamServer | null = null
  let outboxPublisher: OutboxPublisher | null = null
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

      // Stop outbox publisher
      if (outboxPublisher) {
        console.log('📤 Stopping outbox publisher...')
        outboxPublisher.stop()
        console.log('✅ Outbox publisher stopped')
      }

      // Finally stop stream server
      if (streamServer) {
        console.log('📡 Stopping stream server...')
        await streamServer.stop()
        console.log('✅ Stream server stopped')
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

    // 1. Start Durable Streams Server (for real-time sync)
    console.log('📡 Starting stream server...')
    const streamDataDir = dataDir
      ? join(dataDir, 'streams')
      : join(process.cwd(), '.data', 'streams')
    if (!existsSync(streamDataDir)) {
      mkdirSync(streamDataDir, { recursive: true })
    }
    streamServer = await startStreamServer({
      port: streamPort,
      dataDir: streamDataDir,
    })
    console.log(`✅ Stream server running on http://localhost:${streamPort}`)

    // 2. Initialize Drizzle database (for new query functions)
    console.log('🗄️  Initializing Drizzle database...')
    const drizzleDbPath = dataDir
      ? join(dataDir, 'hub-drizzle.db')
      : join(process.cwd(), '.data', 'hub-drizzle.db')
    await runMigrations({ dbPath: drizzleDbPath, verbose: false })
    const drizzleDb = createDrizzleDatabase(drizzleDbPath)
    setThreadsDatabase(drizzleDb)
    setMessagesDatabase(drizzleDb)
    console.log('✅ Drizzle database initialized')

    // 3. Set up remaining database dependencies
    setToolCallsDatabase(drizzleDb)
    setApprovalsDatabase(drizzleDb)
    setWorkersDatabase(drizzleDb)
    console.log('✅ All database modules initialized')

    // 4. Start Outbox Publisher (publishes events from Drizzle to Durable Streams)
    console.log('📤 Starting outbox publisher...')
    const streamUrl = `http://localhost:${streamPort}/v1/stream/state:default`
    outboxPublisher = new OutboxPublisher(drizzleDb, streamUrl, { pollIntervalMs: 100 })
    await outboxPublisher.start()
    console.log('✅ Outbox publisher started')

    // 5. Start Hub Server
    console.log('🏢 Starting hub server...')

    hubServer = await createServer({
      db: drizzleDb,
      port,
      hostname: 'localhost',
      verbose,
    })
    console.log(`✅ Hub server running on http://localhost:${port}\n`)

    // 5. Start Worker Runtime with dev defaults
    console.log('🔧 Starting worker...')
    // Set dev defaults via environment if not already set
    if (!process.env.REMY_WORKER_ID) {
      process.env.REMY_WORKER_ID = 'dev-worker-1'
    }
    if (!process.env.REMY_WORKER_SECRET) {
      process.env.REMY_WORKER_SECRET = 'dev-secret-change-in-production'
    }
    if (!process.env.REMY_HUB_URL) {
      process.env.REMY_HUB_URL = hubUrl
    }

    workerRuntime = new WorkerRuntime()
    await workerRuntime.start()
    console.log('✅ Worker started\n')

    // 3. Client TUI - run separately with `bun client`

    console.log('━'.repeat(50))
    console.log('✨ Remy is ready!')
    console.log('━'.repeat(50))
    console.log(`Hub:      http://localhost:${port}`)
    console.log(`Streams:  http://localhost:${streamPort}`)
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
    if (outboxPublisher) {
      outboxPublisher.stop()
    }
    if (streamServer) {
      await streamServer.stop().catch(console.error)
    }

    process.exit(1)
  }
}

/**
 * Dev command definition
 */
export const devCommand = new Command('dev')
  .description('Start all Remy services in development mode (streams, hub, worker)')
  .option('-p, --port <port>', 'Hub server port', '3100')
  .option('--stream-port <port>', 'Durable Streams server port', '4437')
  .option('--hub-url <url>', 'Hub URL for worker connection')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .option('--data-dir <path>', 'Directory for persistent database storage', '.data')
  .option('--in-memory', 'Use in-memory database (no persistence)', false)
  .action(startDev)
