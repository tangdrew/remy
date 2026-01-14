/**
 * Plugin system for @remy/worker
 *
 * This module provides a complete plugin system for loading and managing tool plugins:
 *
 * - **Loader**: Load plugins from npm packages or local file paths
 * - **Registry**: Central registry for managing and executing plugins
 *
 * @example
 * ```typescript
 * import { loadPlugins, PluginRegistry } from '@remy/worker/plugins'
 * import { loadConfig } from '@remy/worker/config'
 *
 * // Load worker configuration
 * const config = loadConfig()
 *
 * // Load plugins from config
 * const plugins = await loadPlugins(config.plugins)
 *
 * // Register plugins
 * const registry = new PluginRegistry()
 * for (const plugin of plugins) {
 *   registry.register(plugin)
 * }
 *
 * // Get available tools
 * const tools = registry.getAllTools()
 *
 * // Execute a tool
 * const result = await registry.execute('fs:readFile', { path: '/etc/hosts' })
 * ```
 */

export { loadPlugin, loadPlugins, PluginLoadError } from './loader'
export { DuplicateNamespaceError, PluginRegistry, ToolExecutionError } from './registry'
export {
  getPluginsDir,
  loadPluginConfigs,
  loadUserPlugins,
  parsePluginFile,
  type UserPluginConfig,
} from './user-loader'
