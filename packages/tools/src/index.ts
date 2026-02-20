/**
 * @remy/tools - Unified tool plugins package
 *
 * Provides filesystem, shell, and webfetch tool plugins for worker agents.
 */

import type { ToolPlugin } from '@remy/core'
import { FsPlugin } from './fs/index.js'
import { ShellPlugin } from './shell/index.js'

// Re-export plugin classes
export { type BrowserConfig, BrowserPlugin } from './browser/index.js'
export { FsPlugin } from './fs/index.js'
export { type ObsidianConfig, ObsidianPlugin } from './obsidian/index.js'
export { type ShellConfig, ShellPlugin } from './shell/index.js'
export { TasksPlugin } from './tasks/index.js'
export {
  createThreadPlugin,
  type ThreadHandlers,
  ThreadPlugin,
  type ThreadPluginConfig,
  type WaitingType,
} from './thread/index.js'
export { type WebFetchConfig, WebFetchPlugin } from './webfetch/index.js'
export { type WebSearchConfig, WebSearchPlugin } from './web-search/index.js'
export { type GoogleCalendarConfig, GoogleCalendarPlugin } from './google-calendar/index.js'
export { HabitsPlugin, type HabitQueries, type HabitRow, type HabitEntryRow } from './habits/index.js'
export { AppleHealthPlugin, type AppleHealthConfig } from './apple-health/index.js'

/**
 * Configuration options for creating default plugins
 */
export interface DefaultPluginsConfig {
  /** Root directory for filesystem operations */
  rootPath: string
  /** Allow write operations in filesystem plugin */
  allowWrite?: boolean
  /** Default working directory for shell commands */
  cwd?: string
  /** Shell command whitelist */
  allowedCommands?: string[]
  /** Shell command blacklist (extends defaults) */
  blockedCommands?: string[]
  /** Default timeout for shell commands in milliseconds */
  defaultTimeout?: number
}

/**
 * Create default plugin instances with unified configuration
 *
 * @example
 * ```ts
 * const plugins = createDefaultPlugins({
 *   rootPath: '/workspace',
 *   allowWrite: true,
 *   cwd: '/workspace'
 * })
 * ```
 */
export function createDefaultPlugins(config: DefaultPluginsConfig): ToolPlugin[] {
  const fsPlugin = new FsPlugin()
  const shellPlugin = new ShellPlugin({
    cwd: config.cwd,
    allowedCommands: config.allowedCommands,
    blockedCommands: config.blockedCommands,
    defaultTimeout: config.defaultTimeout,
  })

  return [fsPlugin, shellPlugin]
}
