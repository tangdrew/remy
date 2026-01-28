/**
 * Dev Worker Factory
 *
 * Creates a pre-configured WorkerRuntime for development use.
 * Provides sensible defaults and dev-friendly configuration.
 *
 * Loads user plugins from .remy/plugins/ directory.
 */

import type { ToolPlugin } from '@remy/core/types'
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { loadConfig, WorkerRuntime } from '@remy/worker'
import { createDbTools } from '../plugins/db-tools'
import { getDefaultPluginsDir, loadUserPlugins } from '../plugins/loader'

export interface DevWorkerOptions {
  workerId?: string
  hubUrl: string
  workerSecret?: string
  rootPath?: string
  allowWrite?: boolean
  /** Directory containing user plugin configs (default: .remy/plugins/) */
  pluginsDir?: string
}

/**
 * Create a WorkerRuntime configured for development
 *
 * Features:
 * - Pre-configured FsPlugin with write access
 * - Pre-configured ShellPlugin with dev-friendly timeout
 * - Loads user plugins from .remy/plugins/
 * - Automatic worker ID generation
 * - Dev-friendly defaults
 *
 * @param options Configuration options for the dev worker
 * @returns A WorkerRuntime ready to start()
 */
export async function createDevWorker(options: DevWorkerOptions): Promise<WorkerRuntime> {
  const rootPath = options.rootPath ?? process.cwd()
  const pluginsDir = options.pluginsDir ?? getDefaultPluginsDir()

  // Initialize core plugins with dev-friendly config
  const fsPlugin = new FsPlugin()
  await fsPlugin.init({
    rootPath,
    allowWrite: options.allowWrite ?? true,
  })

  const shellPlugin = new ShellPlugin()
  await shellPlugin.init({
    cwd: rootPath,
    defaultTimeout: 120_000, // 2 minutes for dev
  })

  // Start with core plugins
  const plugins: ToolPlugin[] = [fsPlugin, shellPlugin]
  console.log(`   ├─ fs (${fsPlugin.tools.length} tools)`)
  console.log(`   ├─ shell (${shellPlugin.tools.length} tools)`)

  const { plugins: dbPlugins, summary: dbSummary } = await createDbTools()
  for (const line of dbSummary) {
    console.log(line)
  }
  plugins.push(...dbPlugins)

  // Load user plugins from .remy/plugins/
  try {
    const userPlugins = await loadUserPlugins(pluginsDir)
    for (const plugin of userPlugins) {
      console.log(`   ├─ ${plugin.namespace} (${plugin.tools.length} tools) [user plugin]`)
    }
    plugins.push(...userPlugins)
  } catch (error) {
    console.warn(`   ⚠️  Failed to load user plugins from ${pluginsDir}:`, error)
  }

  // Load config to get stable worker ID (auto-generated and persisted if needed)
  const config = loadConfig()

  return new WorkerRuntime({
    config: {
      workerId: options.workerId ?? config.workerId,
      hubUrl: options.hubUrl,
      workerSecret: options.workerSecret ?? config.workerSecret,
      plugins: [], // We provide plugins directly
    },
    plugins,
  })
}
