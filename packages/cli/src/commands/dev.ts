/**
 * Dev Command - Start all Remy components in one process
 *
 * This command starts:
 * 1. Durable Streams server (in-memory event log for sync)
 * 2. OpenCode server (LLM orchestration sidecar)
 * 3. Hub server (database + SSE endpoints + sync proxy)
 * 4. Worker runtime (plugin loading + tool execution)
 * 5. Client TUI (terminal interface) - run separately with `bun client`
 *
 * Features:
 * - Single process for easy development
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Coordinated startup/teardown
 * - Full sync support between hub and client
 */

import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from '@remy/hub'
import { createStore, setStore } from '@remy/hub/db'
import {
  createDevDurableStreamsServer,
  type DevDurableStreamsServer,
} from '@remy/hub/durable-streams-dev'
import { WorkerRuntime } from '@remy/worker'
import { type Subprocess, spawn } from 'bun'
import { Command } from 'commander'

interface DevOptions {
  port?: string
  hubUrl?: string
  verbose?: boolean
  dataDir?: string
  inMemory?: boolean
  opencodePort?: string
  noOpencode?: boolean
  dsPort?: string
  noSync?: boolean
}

/**
 * Wait for OpenCode server to be ready
 */
async function waitForOpenCode(url: string, timeoutMs = 30000): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${url}/health`)
      if (response.ok) {
        return true
      }
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 3000
  const hubUrl = options.hubUrl ?? `http://localhost:${port}`
  const verbose = options.verbose ?? false
  const opencodePort = options.opencodePort ? parseInt(options.opencodePort, 10) : 4096
  const opencodeUrl = `http://localhost:${opencodePort}`
  const skipOpencode = options.noOpencode ?? false
  const dsPort = options.dsPort ? parseInt(options.dsPort, 10) : 4437
  const skipSync = options.noSync ?? false

  // Determine data directory for persistent storage
  const defaultDataDir = join(process.cwd(), '.data')
  const dataDir = options.inMemory ? undefined : (options.dataDir ?? defaultDataDir)

  console.log('🚀 Starting Remy in development mode...\n')

  // Track components for graceful shutdown
  let dsServer: DevDurableStreamsServer | null = null
  let opencodeProcess: Subprocess | null = null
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

      // Stop Durable Streams server
      if (dsServer) {
        console.log('📦 Stopping Durable Streams...')
        await dsServer.stop()
        console.log('✅ Durable Streams stopped')
      }

      // Finally stop OpenCode sidecar
      if (opencodeProcess) {
        console.log('🤖 Stopping OpenCode...')
        opencodeProcess.kill()
        console.log('✅ OpenCode stopped')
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
    // 1. Start Durable Streams server (for sync)
    if (!skipSync) {
      console.log('📦 Starting Durable Streams server...')
      dsServer = await createDevDurableStreamsServer({ port: dsPort })
      console.log(`✅ Durable Streams running on ${dsServer.url}\n`)

      // Set environment for client to enable sync
      process.env.REMY_SYNC_ENABLED = '1'
    } else {
      console.log('⏭️  Skipping Durable Streams (--no-sync flag set)\n')
    }

    // 2. Start OpenCode sidecar (if not disabled)
    if (!skipOpencode) {
      console.log('🤖 Starting OpenCode server...')

      // Check if opencode command exists
      const whichResult = spawn(['which', 'opencode'], {
        stdout: 'pipe',
        stderr: 'pipe',
      })
      await whichResult.exited

      if (whichResult.exitCode !== 0) {
        console.log('⚠️  OpenCode not found in PATH. Install with: npm install -g opencode')
        console.log('   Continuing without OpenCode (LLM processing disabled)')
      } else {
        opencodeProcess = spawn(['opencode', 'serve', '--port', String(opencodePort)], {
          stdout: verbose ? 'inherit' : 'ignore',
          stderr: verbose ? 'inherit' : 'pipe',
        })

        // Wait for OpenCode to be ready
        const ready = await waitForOpenCode(opencodeUrl)
        if (ready) {
          console.log(`✅ OpenCode server running on http://localhost:${opencodePort}\n`)
          // Set environment variable for hub to use
          process.env.OPENCODE_URL = opencodeUrl
        } else {
          console.log('⚠️  OpenCode failed to start within timeout')
          console.log('   Continuing without OpenCode (LLM processing disabled)')
          opencodeProcess.kill()
          opencodeProcess = null
        }
      }
    } else {
      console.log('⏭️  Skipping OpenCode (--no-opencode flag set)\n')
    }

    // 3. Start Hub Server
    console.log('🏢 Starting hub server...')

    // Create data directory if using persistent storage
    if (dataDir) {
      if (!existsSync(dataDir)) {
        mkdirSync(dataDir, { recursive: true })
      }
      console.log(`📁 Using persistent database at ${dataDir}`)
    } else {
      console.log('💾 Using in-memory database (data will not persist)')
    }

    const store = await createStore(dataDir)
    setStore(store) // Set as global instance for query functions

    // Configure sync if Durable Streams is running
    const syncConfig = dsServer
      ? {
          durableStreamsUrl: dsServer.url,
          durableStreamsToken: '',
          hubBaseUrl: hubUrl,
        }
      : undefined

    hubServer = await createServer({
      store,
      port,
      hostname: 'localhost',
      verbose,
      opencodeUrl: process.env.OPENCODE_URL,
      sync: syncConfig,
    })
    console.log(`✅ Hub server running on http://localhost:${port}\n`)

    // 4. Start Worker Runtime with dev defaults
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

    // 5. Client TUI - run separately with `bun client`

    console.log('━'.repeat(50))
    console.log('✨ Remy is ready!')
    console.log('━'.repeat(50))
    if (dsServer) {
      console.log(`DurableStreams: ${dsServer.url}`)
    }
    if (opencodeProcess) {
      console.log(`OpenCode: http://localhost:${opencodePort}`)
    }
    console.log(`Hub:      http://localhost:${port}`)
    if (dsServer) {
      console.log(`Sync:     Enabled at /sync/*`)
    }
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
    if (dsServer) {
      await dsServer.stop().catch(console.error)
    }
    if (opencodeProcess) {
      opencodeProcess.kill()
    }

    process.exit(1)
  }
}

/**
 * Dev command definition
 */
export const devCommand = new Command('dev')
  .description('Start all Remy services in development mode (DS, hub, worker)')
  .option('-p, --port <port>', 'Hub server port', '3100')
  .option('--ds-port <port>', 'Durable Streams server port', '4437')
  .option('--opencode-port <port>', 'OpenCode server port', '4096')
  .option('--no-opencode', 'Skip starting OpenCode sidecar')
  .option('--no-sync', 'Disable sync (skip Durable Streams)')
  .option('--hub-url <url>', 'Hub URL for worker connection')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .option('--data-dir <path>', 'Directory for persistent database storage', '.data')
  .option('--in-memory', 'Use in-memory database (no persistence)', false)
  .action(startDev)
