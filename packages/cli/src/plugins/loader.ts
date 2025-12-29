/**
 * User Plugin Loader
 *
 * Loads plugin configurations from .remy/plugins/ directory.
 * Similar pattern to schedule loader - markdown files with YAML frontmatter.
 *
 * Format:
 * ```markdown
 * ---
 * plugin: "@remy/tools"          # npm package or local path
 * export: ObsidianPlugin         # Named export from the package
 * enabled: true
 * config:
 *   vaultPath: ~/my-vault
 *   timezone: America/Los_Angeles
 * ---
 *
 * # Optional description/notes about this plugin config
 * ```
 */

import { existsSync, readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { parse as parseYaml } from 'yaml'
import type { ToolPlugin } from '@remy/core/types'

/**
 * Plugin configuration from file
 */
export interface PluginFileConfig {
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
 * Parse a single plugin config file
 */
export async function parsePluginFile(filePath: string): Promise<PluginFileConfig> {
  const content = await readFile(filePath, 'utf-8')
  const { frontmatter } = parseFrontmatter(content)

  const key = basename(filePath, '.md')

  if (!frontmatter.plugin) {
    throw new Error(`Plugin config ${key}: 'plugin' field is required`)
  }

  // Expand ~ in config paths
  const config = frontmatter.config || {}
  for (const [k, v] of Object.entries(config)) {
    if (typeof v === 'string' && v.includes('~')) {
      config[k] = expandPath(v)
    }
  }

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
export async function loadPluginConfigs(pluginsDir: string): Promise<PluginFileConfig[]> {
  if (!existsSync(pluginsDir)) {
    return []
  }

  const files = readdirSync(pluginsDir).filter((f) => f.endsWith('.md'))
  const configs: PluginFileConfig[] = []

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
      console.error(`[plugin-loader] Failed to parse ${file}:`, error)
    }
  }

  return configs
}

/**
 * Load and instantiate plugins from config files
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

      // Get the exported class
      const PluginClass = module[config.export] as new () => ToolPlugin

      if (!PluginClass) {
        throw new Error(`Export '${config.export}' not found in '${config.plugin}'`)
      }

      // Instantiate and initialize
      const plugin = new PluginClass()

      if (plugin.init) {
        await plugin.init(config.config)
      }

      plugins.push(plugin)
      console.log(`[plugin-loader] Loaded plugin: ${config.key} (${plugin.namespace})`)
    } catch (error) {
      console.error(`[plugin-loader] Failed to load plugin ${config.key}:`, error)
    }
  }

  return plugins
}

/**
 * Default plugins directory path
 */
export function getDefaultPluginsDir(): string {
  return join(process.cwd(), '.remy', 'plugins')
}
