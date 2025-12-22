/**
 * Plugin loader - dynamically loads plugins from npm packages or local paths
 *
 * Supports:
 * - npm packages (via dynamic import)
 * - Local file paths (absolute or relative to project)
 * - ESM and CommonJS modules
 */

import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import type { ToolPlugin } from '@remy/core'
import type { PluginConfig } from '../config'

/**
 * Error thrown when plugin loading fails
 */
export class PluginLoadError extends Error {
  override readonly cause?: Error

  constructor(
    message: string,
    public readonly pluginRef: string,
    cause?: Error
  ) {
    super(message)
    this.name = 'PluginLoadError'
    this.cause = cause
  }
}

/**
 * Load a single plugin from npm package or local path
 *
 * @param config - Plugin configuration
 * @returns Loaded and initialized plugin
 * @throws {PluginLoadError} If plugin cannot be loaded or is invalid
 */
export async function loadPlugin(config: PluginConfig): Promise<ToolPlugin> {
  if (!config.enabled) {
    throw new PluginLoadError('Plugin is disabled', config.package || config.path || 'unknown')
  }

  const pluginRef = config.package || config.path!
  let modulePath: string

  try {
    // Resolve module path
    if (config.package) {
      // npm package - use package name directly
      modulePath = config.package
    } else if (config.path) {
      // Local path - resolve relative to current working directory
      modulePath = isAbsolute(config.path) ? config.path : resolve(process.cwd(), config.path)

      // Verify file exists
      if (!existsSync(modulePath)) {
        throw new PluginLoadError(`Plugin file not found: ${modulePath}`, pluginRef)
      }
    } else {
      throw new PluginLoadError('Plugin config must specify either package or path', pluginRef)
    }

    // Dynamic import
    const imported = await import(modulePath)

    // Extract plugin object (handle both default and named exports)
    const plugin: ToolPlugin = imported.default || imported.plugin || (imported as ToolPlugin)

    // Validate plugin structure
    validatePlugin(plugin, pluginRef)

    // Initialize plugin if it has an init method
    if (plugin.init) {
      await plugin.init(config.config || {})
    }

    return plugin
  } catch (error) {
    if (error instanceof PluginLoadError) {
      throw error
    }

    throw new PluginLoadError(
      `Failed to load plugin: ${error instanceof Error ? error.message : String(error)}`,
      pluginRef,
      error instanceof Error ? error : undefined
    )
  }
}

/**
 * Load multiple plugins in parallel
 *
 * @param configs - Array of plugin configurations
 * @returns Array of loaded plugins (excludes disabled plugins)
 * @throws {PluginLoadError} If any enabled plugin fails to load
 */
export async function loadPlugins(configs: PluginConfig[]): Promise<ToolPlugin[]> {
  // Filter out disabled plugins
  const enabledConfigs = configs.filter((c) => c.enabled !== false)

  // Load all enabled plugins in parallel
  const results = await Promise.allSettled(enabledConfigs.map((config) => loadPlugin(config)))

  // Collect loaded plugins and errors
  const plugins: ToolPlugin[] = []
  const errors: PluginLoadError[] = []

  for (let i = 0; i < results.length; i++) {
    const result = results[i]!
    const config = enabledConfigs[i]!
    const pluginRef = config.package || config.path || 'unknown'

    if (result.status === 'fulfilled') {
      plugins.push(result.value)
    } else {
      errors.push(
        new PluginLoadError(
          `Failed to load plugin: ${result.reason}`,
          pluginRef,
          result.reason instanceof Error ? result.reason : undefined
        )
      )
    }
  }

  // If any plugins failed to load, throw with details
  if (errors.length > 0) {
    const errorMessages = errors.map((e) => `  - ${e.pluginRef}: ${e.message}`).join('\n')
    throw new PluginLoadError(
      `Failed to load ${errors.length} plugin(s):\n${errorMessages}`,
      'multiple'
    )
  }

  return plugins
}

/**
 * Validate that an object conforms to the ToolPlugin interface
 */
function validatePlugin(plugin: unknown, pluginRef: string): asserts plugin is ToolPlugin {
  if (!plugin || typeof plugin !== 'object') {
    throw new PluginLoadError('Plugin must be an object', pluginRef)
  }

  const p = plugin as Partial<ToolPlugin>

  if (!p.namespace || typeof p.namespace !== 'string') {
    throw new PluginLoadError('Plugin must have a namespace property (string)', pluginRef)
  }

  if (!Array.isArray(p.tools)) {
    throw new PluginLoadError('Plugin must have a tools property (array)', pluginRef)
  }

  if (!p.execute || typeof p.execute !== 'function') {
    throw new PluginLoadError('Plugin must have an execute method', pluginRef)
  }

  // Validate each tool definition
  for (let i = 0; i < p.tools.length; i++) {
    const tool = p.tools[i]
    if (!tool || typeof tool !== 'object') {
      throw new PluginLoadError(`Tool at index ${i} must be an object`, pluginRef)
    }

    if (!tool.name || typeof tool.name !== 'string') {
      throw new PluginLoadError(`Tool at index ${i} must have a name property (string)`, pluginRef)
    }

    if (!tool.description || typeof tool.description !== 'string') {
      throw new PluginLoadError(
        `Tool "${tool.name}" must have a description property (string)`,
        pluginRef
      )
    }

    if (!tool.inputSchema || typeof tool.inputSchema !== 'object') {
      throw new PluginLoadError(
        `Tool "${tool.name}" must have an inputSchema property (object)`,
        pluginRef
      )
    }
  }

  // Optional methods validation
  if (p.init && typeof p.init !== 'function') {
    throw new PluginLoadError('Plugin init property must be a function', pluginRef)
  }

  if (p.destroy && typeof p.destroy !== 'function') {
    throw new PluginLoadError('Plugin destroy property must be a function', pluginRef)
  }
}
