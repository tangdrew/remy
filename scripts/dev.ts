#!/usr/bin/env bun

/**
 * Development Script - Start app + worker together
 *
 * This script:
 * 1. Starts the TanStack Start app (packages/app) on port 3000
 * 2. Waits for the app to be ready
 * 3. Starts a worker runtime pointing at the app
 * 4. Handles graceful shutdown of both
 *
 * Usage:
 *   bun scripts/dev.ts
 *   bun scripts/dev.ts --port 3001
 *   bun scripts/dev.ts --verbose
 */

import { spawn, type Subprocess } from 'bun'
import os from 'node:os'
import path from 'node:path'
import type { ToolPlugin } from '@remy/core/types'
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { WorkerRuntime } from '@remy/worker'

interface DevOptions {
  port: number
  verbose: boolean
  host: string
}

// Parse CLI arguments
function parseArgs(): DevOptions {
  const args = process.argv.slice(2)
  const options: DevOptions = {
    port: 3000,
    verbose: false,
    host: 'localhost',
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--port' || arg === '-p') {
      options.port = parseInt(args[++i], 10)
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true
    } else if (arg === '--host') {
      options.host = args[++i]
    }
  }

  return options
}

// Wait for a URL to become available
async function waitForServer(url: string, maxAttempts = 30): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const response = await fetch(url, { method: 'HEAD' })
      if (response.ok || response.status === 404) {
        return true
      }
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  return false
}

// Load user plugins from .remy/plugins/ directory
async function loadUserPlugins(): Promise<ToolPlugin[]> {
  const pluginsDir = path.join(os.homedir(), '.remy', 'plugins')
  const plugins: ToolPlugin[] = []

  try {
    const { loadUserPlugins } = await import('../packages/cli/src/plugins/loader')
    const userPlugins = await loadUserPlugins(pluginsDir)
    plugins.push(...userPlugins)
  } catch (error) {
    // Plugins directory might not exist, that's fine
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[dev] Warning: Failed to load user plugins: ${error}`)
    }
  }

  return plugins
}

// Create and configure worker runtime
async function createWorker(hubUrl: string): Promise<WorkerRuntime> {
  const rootPath = process.cwd()

  // Initialize core plugins
  const fsPlugin = new FsPlugin()
  await fsPlugin.init({
    rootPath,
    allowWrite: true,
  })

  const shellPlugin = new ShellPlugin()
  await shellPlugin.init({
    cwd: rootPath,
    defaultTimeout: 120_000, // 2 minutes for dev
  })

  // Start with core plugins
  const plugins: ToolPlugin[] = [fsPlugin, shellPlugin]

  // Load user plugins
  const userPlugins = await loadUserPlugins()
  plugins.push(...userPlugins)

  return new WorkerRuntime({
    config: {
      workerId: `dev-${os.hostname()}-${process.pid}`,
      hubUrl,
      workerSecret: process.env.REMY_WORKER_SECRET ?? 'dev-secret',
      plugins: [],
    },
    plugins,
  })
}

async function main() {
  const options = parseArgs()
  const hubUrl = `http://${options.host}:${options.port}`

  console.log('🚀 Starting Remy in development mode...\n')

  let appProcess: Subprocess | null = null
  let workerRuntime: WorkerRuntime | null = null
  let isShuttingDown = false

  // Graceful shutdown handler
  const shutdown = async (signal: string) => {
    if (isShuttingDown) {
      console.log('⚠️  Forced shutdown...')
      process.exit(1)
    }

    isShuttingDown = true
    console.log(`\n📡 Received ${signal}, shutting down gracefully...`)

    try {
      // Stop worker first
      if (workerRuntime) {
        console.log('🔧 Stopping worker...')
        await workerRuntime.stop()
        console.log('✅ Worker stopped')
      }

      // Then stop app
      if (appProcess) {
        console.log('🌐 Stopping app...')
        appProcess.kill()
        console.log('✅ App stopped')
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
    // 1. Start the app
    console.log(`🌐 Starting app on port ${options.port}...`)

    appProcess = spawn({
      cmd: ['bun', 'run', 'dev'],
      cwd: path.join(process.cwd(), 'packages', 'app'),
      env: {
        ...process.env,
        PORT: String(options.port),
      },
      stdout: options.verbose ? 'inherit' : 'pipe',
      stderr: 'inherit',
    })

    // Wait for app to be ready
    console.log('⏳ Waiting for app to be ready...')
    const appReady = await waitForServer(hubUrl)

    if (!appReady) {
      throw new Error('App failed to start within timeout')
    }
    console.log(`✅ App running on ${hubUrl}`)

    // 2. Start the worker
    console.log('\n🔧 Starting worker...')
    workerRuntime = await createWorker(hubUrl)
    await workerRuntime.start()
    const stats = workerRuntime.getStats()
    console.log(`✅ Worker started with ${stats.toolCount} tools`)

    // Print summary
    console.log('\n' + '━'.repeat(50))
    console.log('✨ Remy is ready!')
    console.log('━'.repeat(50))
    console.log(`App:      ${hubUrl}`)
    console.log(`Worker:   Connected (${stats.toolCount} tools)`)
    console.log('━'.repeat(50))
    console.log('\nPress Ctrl+C to stop\n')

    // Keep process alive - wait for app process
    await appProcess.exited
  } catch (error) {
    console.error('❌ Failed to start dev mode:', error)

    // Clean up on error
    if (workerRuntime) {
      await workerRuntime.stop().catch(console.error)
    }
    if (appProcess) {
      appProcess.kill()
    }

    process.exit(1)
  }
}

main()
