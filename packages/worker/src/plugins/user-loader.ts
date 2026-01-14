/**
 * User Plugin Loader
 *
 * Loads plugin configurations from a .remy/plugins/ directory.
 * Plugins are defined as markdown files with YAML frontmatter.
 *
 * Format:
 * ```markdown
 * ---
 * plugin: "@remy/tools"          # npm package or local path
 * export: ObsidianPlugin         # Named export from the package
 * enabled: true
 * config:
 *   vaultPath: ~/my-vault
 *   timezone: America/New_York
 * ---
 *
 * # Optional description/notes about this plugin config
 * ```
 *
 * Environment variable:
 * - REMY_DIR: path to directory containing plugins/ folder
 */

import { existsSync, readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { ToolPlugin } from '@remy/core'
import { parse as parseYaml } from 'yaml'

/**
 * Plugin configuration from file
 */
export interface UserPluginConfig {
  /** Config file key (filename without extension) */
  key: string

  /** Package name or local path */
  plugin: string

  /** Named export from the package (default: 'default') */
  export: string

  /** Whether plugin is enabled */
  enabled: boolean

  /** Plugin-specific configuration passed to init() */
  config: Record<string, unknown>

  /** Source file path */
  sourcePath: string
}

/**
 * Frontmatter schema
 */
interface PluginFrontmatter {
  plugin?: string
  export?: string
  enabled?: boolean
  config?: Record<string, unknown>
}

/**
 * Parse frontmatter from markdown content
 */
function parseFrontmatter(content: string): { frontmatter: PluginFrontmatter; body: string } {
  const frontmatterRegex = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/
  const match = content.match(frontmatterRegex)

  if (!match) {
    return { frontmatter: {}, body: content }
  }

  const yamlContent = match[1]
  const body = match[2] ?? ''

  try {
    const frontmatter = parseYaml(yamlContent ?? '') as PluginFrontmatter
    if (!frontmatter || typeof frontmatter !== 'object') {
      return { frontmatter: {}, body: (body ?? '').trim() }
    }
    return { frontmatter, body: (body ?? '').trim() }
  } catch (error) {
    throw new Error(`Failed to parse frontmatter: ${error}`)
  }
}

/**
 * Expand ~ to home directory in paths
 */
function expandPath(path: string): string {
  if (path.startsWith('~/')) {
    return join(process.env.HOME || '', path.slice(2))
  }
  return path
}

/**
 * Recursively expand ~ in config values
 */
function expandConfigPaths(config: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(config)) {
    if (typeof value === 'string' && value.includes('~')) {
      result[key] = expandPath(value)
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = expandConfigPaths(value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }

  return result
}

/**
 * Parse a single plugin config file
 */
export async function parsePluginFile(filePath: string): Promise<UserPluginConfig> {
  const content = await readFile(filePath, 'utf-8')
  const { frontmatter } = parseFrontmatter(content)

  const key = basename(filePath, '.md')

  if (!frontmatter.plugin) {
    throw new Error(`Plugin config ${key}: 'plugin' field is required`)
  }

  // Expand ~ in config paths
  const config = expandConfigPaths(frontmatter.config || {})

  return {
    key,
    plugin: frontmatter.plugin,
    export: frontmatter.export || 'default',
    enabled: frontmatter.enabled ?? true,
    config,
    sourcePath: filePath,
  }
}

/**
 * Load all plugin config files from a directory
 */
export async function loadPluginConfigs(pluginsDir: string): Promise<UserPluginConfig[]> {
  if (!existsSync(pluginsDir)) {
    return []
  }

  const files = readdirSync(pluginsDir).filter((f) => f.endsWith('.md'))
  const configs: UserPluginConfig[] = []

  for (const file of files) {
    const filePath = join(pluginsDir, file)

    if (statSync(filePath).isDirectory()) {
      continue
    }

    try {
      const config = await parsePluginFile(filePath)
      if (config.enabled) {
        configs.push(config)
      }
    } catch (error) {
      console.error(`[user-plugin-loader] Failed to parse ${file}:`, error)
    }
  }

  return configs
}

/**
 * Load and instantiate plugins from config files
 *
 * @param pluginsDir - Path to plugins directory (e.g., /path/to/.remy/plugins)
 * @returns Array of loaded and initialized plugins
 */
export async function loadUserPlugins(pluginsDir: string): Promise<ToolPlugin[]> {
  const configs = await loadPluginConfigs(pluginsDir)
  const plugins: ToolPlugin[] = []

  for (const config of configs) {
    try {
      // Dynamically import the plugin package
      let module: Record<string, unknown>

      if (config.plugin.startsWith('.') || config.plugin.startsWith('/')) {
        // Local path
        module = await import(config.plugin)
      } else {
        // npm package
        module = await import(config.plugin)
      }

      // Get the exported value
      const exported = module[config.export]

      if (!exported) {
        throw new Error(`Export '${config.export}' not found in '${config.plugin}'`)
      }

      let plugin: ToolPlugin

      // Handle both class exports (need instantiation) and object exports
      if (typeof exported === 'function') {
        // Class - instantiate it
        const PluginClass = exported as new () => ToolPlugin
        plugin = new PluginClass()
      } else {
        // Already an object instance
        plugin = exported as ToolPlugin
      }

      // Initialize plugin if it has an init method
      if (plugin.init) {
        await plugin.init(config.config)
      }

      plugins.push(plugin)
      console.log(`[user-plugin-loader] Loaded plugin: ${config.key} (${plugin.namespace})`)
    } catch (error) {
      console.error(`[user-plugin-loader] Failed to load plugin ${config.key}:`, error)
    }
  }

  return plugins
}

/**
 * Get the plugins directory path from REMY_DIR or a provided path
 *
 * @param remyDir - Optional path to .remy directory (defaults to REMY_DIR env var)
 * @returns Path to plugins directory, or null if not configured
 */
export function getPluginsDir(remyDir?: string): string | null {
  const dir = remyDir || process.env.REMY_DIR

  if (!dir) {
    return null
  }

  return join(expandPath(dir), 'plugins')
}
