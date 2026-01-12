/**
 * Dev Command - Start all Remy components
 *
 * This command starts:
 * 1. Server (TanStack Start app with SSR + API routes)
 * 2. Worker runtime (plugin loading + tool execution)
 *
 * Features:
 * - Coordinated startup/teardown
 * - Graceful shutdown on SIGINT/SIGTERM
 * - Direct sync between server and clients via Zero Sync (Postgres + zero-cache)
 */

import type { WorkerRuntime } from '@remy/worker'
import { Command } from 'commander'
import { spawn, type ChildProcess } from 'child_process'
import { createDevWorker } from './dev-worker'
import path from 'path'

interface DevOptions {
  port?: string
  serverUrl?: string
  verbose?: boolean
  host?: string
}

/**
 * Start all components in development mode
 */
async function startDev(options: DevOptions): Promise<void> {
  const port = options.port ? parseInt(options.port, 10) : 3000
  const host = options.host ?? 'localhost'
  const serverUrl = options.serverUrl ?? `http://${host}:${port}`
  const verbose = options.verbose ?? false

  console.log('🚀 Starting Remy in development mode...\n')

  // Track components for graceful shutdown
  let serverProcess: ChildProcess | null = null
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

      // Then stop server
      if (serverProcess) {
        console.log('🌐 Stopping server...')
        serverProcess.kill('SIGTERM')
        // Wait for process to exit
        await new Promise<void>((resolve) => {
          if (!serverProcess) {
            resolve()
            return
          }
          serverProcess.on('exit', () => resolve())
          setTimeout(() => {
            if (serverProcess && !serverProcess.killed) {
              serverProcess.kill('SIGKILL')
            }
            resolve()
          }, 5000)
        })
        console.log('✅ Server stopped')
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
    // 1. Verify DATABASE_URL is set
    if (!process.env.DATABASE_URL) {
      throw new Error(
        'DATABASE_URL environment variable is required. Set it to your Postgres connection string.'
      )
    }
    console.log('✅ Environment validated')

    // 2. Start Server (TanStack Start)
    console.log('🌐 Starting server...')
    const serverDir = path.join(process.cwd(), 'packages', 'server')

    serverProcess = spawn('bun', ['run', 'dev'], {
      cwd: serverDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        PORT: port.toString(),
        HOST: host,
      },
    })

    serverProcess.on('error', (error) => {
      console.error('❌ Failed to start server:', error)
      process.exit(1)
    })

    serverProcess.on('exit', (code, signal) => {
      if (!isShuttingDown) {
        console.error(`❌ Server exited unexpectedly (code: ${code}, signal: ${signal})`)
        process.exit(1)
      }
    })

    // Wait for server to be ready
    console.log(`⏳ Waiting for server to start on http://${host}:${port}...`)
    await waitForServer(serverUrl, 30000)
    console.log(`✅ Server running on http://${host}:${port}\n`)

    // 3. Start Worker Runtime with dev defaults
    console.log('🔧 Starting worker...')
    workerRuntime = await createDevWorker({
      workerId: process.env.REMY_WORKER_ID ?? `dev-worker-${Date.now()}`,
      hubUrl: serverUrl,
      workerSecret: process.env.REMY_WORKER_SECRET ?? 'dev-secret-change-in-production',
      rootPath: process.cwd(),
      allowWrite: true,
    })
    await workerRuntime.start()
    console.log(`✅ Worker started with ${workerRuntime.getStats().toolCount} tools\n`)

    console.log('━'.repeat(50))
    console.log('✨ Remy is ready!')
    console.log('━'.repeat(50))
    console.log(`Server:   http://${host}:${port}`)
    console.log(`Worker:   Connected (${workerRuntime.getStats().toolCount} tools)`)
    console.log('━'.repeat(50))
    console.log('\nPress Ctrl+C to stop\n')

    // Keep process alive
    await new Promise(() => {}) // Never resolves
  } catch (error) {
    console.error('❌ Failed to start dev mode:', error)

    // Clean up on error
    if (workerRuntime) {
      await workerRuntime.stop().catch(console.error)
    }
    if (serverProcess) {
      serverProcess.kill('SIGTERM')
    }

    process.exit(1)
  }
}

/**
 * Wait for server to be ready by polling the root endpoint
 */
async function waitForServer(url: string, timeout: number): Promise<void> {
  const start = Date.now()

  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(url)
      // Accept any response (200, 404, etc.) - just need the server to be up
      if (response.status) {
        return
      }
    } catch {
      // Server not ready yet, continue polling
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error(`Server did not start within ${timeout}ms`)
}

/**
 * Dev command definition
 */
export const devCommand = new Command('dev')
  .description('Start all Remy services in development mode (server, worker)')
  .option('-p, --port <port>', 'Server port', '3000')
  .option('--server-url <url>', 'Server URL for worker connection')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .option('--host <host>', 'Host to bind servers to', 'localhost')
  .action(startDev)
