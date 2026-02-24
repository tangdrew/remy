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

import { existsSync, watch, type FSWatcher } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ToolPlugin } from '@remy/core/types'
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { loadConfig, WorkerRuntime } from '@remy/worker'
import { type Subprocess, spawn } from 'bun'
import { createDbTools } from '../packages/cli/src/plugins/db-tools'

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
async function loadUserPluginsFromDir(): Promise<ToolPlugin[]> {
  // Check REMY_DIR env var first, then fall back to .remy in current directory
  const remyDir = process.env.REMY_DIR || path.join(process.cwd(), '.remy')
  const pluginsDir = path.join(remyDir, 'plugins')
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
async function createWorker(
  hubUrl: string
): Promise<{ runtime: WorkerRuntime; pluginSummary: string[]; workerId: string }> {
  const rootPath = process.cwd()

  // Load config to get stable worker ID (auto-generated and persisted if needed)
  const config = loadConfig()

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
  const pluginSummary: string[] = [
    `   ├─ fs (${fsPlugin.tools.length} tools)`,
    `   ├─ shell (${shellPlugin.tools.length} tools)`,
  ]

  const { plugins: dbPlugins, summary: dbSummary } = await createDbTools()
  pluginSummary.push(...dbSummary)
  plugins.push(...dbPlugins)

  // Load user plugins
  const userPlugins = await loadUserPluginsFromDir()
  for (const plugin of userPlugins) {
    pluginSummary.push(`   ├─ ${plugin.namespace} (${plugin.tools.length} tools) [user plugin]`)
  }
  plugins.push(...userPlugins)

  const runtime = new WorkerRuntime({
    config: {
      workerId: config.workerId,
      hubUrl,
      workerSecret: config.workerSecret,
      plugins: [],
    },
    plugins,
  })

  return { runtime, pluginSummary, workerId: config.workerId }
}

async function main() {
  const options = parseArgs()
  const hubUrl = `http://${options.host}:${options.port}`

  console.log('🚀 Starting Remy in development mode...\n')

  let appProcess: Subprocess | null = null
  let workerRuntime: WorkerRuntime | null = null
  let isShuttingDown = false
  let pluginWatcher: FSWatcher | null = null
  let pluginDebounceTimer: ReturnType<typeof setTimeout> | null = null

  // Graceful shutdown handler
  const shutdown = async (signal: string) => {
    if (isShuttingDown) {
      console.log('⚠️  Forced shutdown...')
      process.exit(1)
    }

    isShuttingDown = true
    console.log(`\n📡 Received ${signal}, shutting down gracefully...`)

    try {
      // Stop plugin watcher
      if (pluginDebounceTimer) clearTimeout(pluginDebounceTimer)
      if (pluginWatcher) {
        pluginWatcher.close()
        pluginWatcher = null
      }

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

    // Initialize server-side components (schedules, scheduler, etc.)
    console.log('⚙️  Initializing server...')
    try {
      const initResponse = await fetch(`${hubUrl}/api/init`)
      if (initResponse.ok) {
        const initResult = await initResponse.json()
        console.log('✅ Server initialized')

        // Display schedule info
        if (initResult.schedulesSynced > 0) {
          const parts: string[] = []
          if (initResult.schedulesCreated > 0) parts.push(`${initResult.schedulesCreated} created`)
          if (initResult.schedulesUpdated > 0) parts.push(`${initResult.schedulesUpdated} updated`)
          const unchanged =
            initResult.schedulesSynced - initResult.schedulesCreated - initResult.schedulesUpdated
          if (unchanged > 0) parts.push(`${unchanged} unchanged`)
          console.log(`   Schedules: ${initResult.schedulesSynced} synced (${parts.join(', ')})`)
        } else {
          console.log('   Schedules: None found')
        }

        // Display obsidian status
        if (initResult.obsidianEnabled) {
          console.log('   Obsidian: Connected')
        }

        // Display scheduler status
        if (initResult.schedulerStarted) {
          console.log('   Scheduler: Running (5s poll)')
        }
      } else {
        console.warn('⚠️  Server init returned non-ok status:', initResponse.status)
      }
    } catch (error) {
      console.warn('⚠️  Server init failed:', error)
    }

    // 2. Start the worker
    console.log('\n🔧 Starting worker with plugins:')
    const { runtime, pluginSummary, workerId } = await createWorker(hubUrl)
    workerRuntime = runtime
    for (const line of pluginSummary) {
      console.log(line)
    }
    await workerRuntime.start()
    const stats = workerRuntime.getStats()
    console.log(`✅ Worker started (${stats.pluginCount} plugins, ${stats.toolCount} tools)`)
    console.log(`   Worker ID: ${workerId}`)

    // Watch .remy/plugins/ for changes and restart worker
    const remyDir = process.env.REMY_DIR || path.join(process.cwd(), '.remy')
    const pluginsDir = path.join(remyDir, 'plugins')
    if (existsSync(pluginsDir)) {
      let isRestarting = false
      pluginWatcher = watch(pluginsDir, (eventType, filename) => {
        if (!filename?.endsWith('.md')) return
        if (isRestarting) return

        if (pluginDebounceTimer) clearTimeout(pluginDebounceTimer)
        pluginDebounceTimer = setTimeout(async () => {
          if (isRestarting || isShuttingDown) return
          isRestarting = true

          console.log(`\n🔄 Plugin change detected (${filename}), restarting worker...`)
          try {
            // Stop current worker
            if (workerRuntime) {
              await workerRuntime.stop()
            }

            // Recreate and start worker with fresh plugins
            const { runtime, pluginSummary, workerId } = await createWorker(hubUrl)
            workerRuntime = runtime
            console.log('🔧 Reloaded worker plugins:')
            for (const line of pluginSummary) {
              console.log(line)
            }
            await workerRuntime.start()
            const newStats = workerRuntime.getStats()
            console.log(
              `✅ Worker restarted (${newStats.pluginCount} plugins, ${newStats.toolCount} tools)\n`
            )
          } catch (error) {
            console.error('❌ Failed to restart worker:', error)
          } finally {
            isRestarting = false
          }
        }, 1500)
      })
      console.log(`👀 Watching ${pluginsDir} for plugin changes`)
    }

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
