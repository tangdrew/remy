/**
 * Dev Worker Factory
 *
 * Creates a pre-configured WorkerRuntime for development use.
 * Provides sensible defaults and dev-friendly configuration.
 */

import os from 'node:os'
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { WorkerRuntime } from '@remy/worker'

export interface DevWorkerOptions {
  workerId?: string
  hubUrl: string
  workerSecret?: string
  rootPath?: string
  allowWrite?: boolean
}

/**
 * Create a WorkerRuntime configured for development
 *
 * Features:
 * - Pre-configured FsPlugin with write access
 * - Pre-configured ShellPlugin with dev-friendly timeout
 * - Automatic worker ID generation
 * - Dev-friendly defaults
 *
 * @param options Configuration options for the dev worker
 * @returns A WorkerRuntime ready to start()
 */
export async function createDevWorker(options: DevWorkerOptions): Promise<WorkerRuntime> {
  const rootPath = options.rootPath ?? process.cwd()

  // Initialize plugins with dev-friendly config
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

  return new WorkerRuntime({
    config: {
      workerId: options.workerId ?? `dev-${os.hostname()}-${process.pid}`,
      hubUrl: options.hubUrl,
      workerSecret: options.workerSecret ?? 'dev-secret',
      plugins: [], // We provide plugins directly
    },
    plugins: [fsPlugin, shellPlugin],
  })
}
