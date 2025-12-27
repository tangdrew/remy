/**
 * Plugin registry - central registry for managing loaded plugins and executing tools
 *
 * The registry:
 * - Maintains a map of plugins by namespace
 * - Provides tool lookup across all plugins
 * - Routes tool execution to the correct plugin
 * - Handles plugin lifecycle (destroy)
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core'

/**
 * Error thrown when tool execution fails
 */
export class ToolExecutionError extends Error {
  override readonly cause?: Error

  constructor(
    message: string,
    public readonly toolName: string,
    cause?: Error
  ) {
    super(message)
    this.name = 'ToolExecutionError'
    this.cause = cause
  }
}

/**
 * Error thrown when duplicate plugin namespace is detected
 */
export class DuplicateNamespaceError extends Error {
  constructor(namespace: string) {
    super(`Plugin namespace "${namespace}" is already registered`)
    this.name = 'DuplicateNamespaceError'
  }
}

/**
 * Central registry for managing loaded plugins
 *
 * Design principle: Deep module with simple interface
 * - Simple: register, execute, get tools
 * - Deep: handles namespacing, routing, lifecycle, error handling
 */
export class PluginRegistry {
  private plugins = new Map<string, ToolPlugin>()
  private toolIndex = new Map<string, { plugin: ToolPlugin; tool: ToolDefinition }>()

  /**
   * Register a plugin in the registry
   *
   * @param plugin - Plugin to register
   * @throws {DuplicateNamespaceError} If namespace is already registered
   */
  register(plugin: ToolPlugin): void {
    // Check for duplicate namespace
    if (this.plugins.has(plugin.namespace)) {
      throw new DuplicateNamespaceError(plugin.namespace)
    }

    // Register plugin
    this.plugins.set(plugin.namespace, plugin)

    // Index all tools for fast lookup
    for (const tool of plugin.tools) {
      const toolName = this.getQualifiedToolName(plugin.namespace, tool.name)
      this.toolIndex.set(toolName, { plugin, tool })

      // Also index without namespace for convenience (if no collision)
      if (!this.toolIndex.has(tool.name)) {
        this.toolIndex.set(tool.name, { plugin, tool })
      }
    }
  }

  /**
   * Get a plugin by namespace
   *
   * @param namespace - Plugin namespace
   * @returns Plugin instance or undefined if not found
   */
  getPlugin(namespace: string): ToolPlugin | undefined {
    return this.plugins.get(namespace)
  }

  /**
   * Get a plugin that provides a specific tool
   *
   * @param toolName - Tool name (qualified or unqualified)
   * @returns Plugin instance or undefined if tool not found
   */
  getPluginForTool(toolName: string): ToolPlugin | undefined {
    const entry = this.toolIndex.get(toolName)
    return entry?.plugin
  }

  /**
   * Get all registered plugins
   *
   * @returns Array of all registered plugins
   */
  getAllPlugins(): ToolPlugin[] {
    return Array.from(this.plugins.values())
  }

  /**
   * Get all available tool definitions across all plugins
   *
   * @returns Array of all tool definitions with qualified names
   */
  getAllTools(): ToolDefinition[] {
    const tools: ToolDefinition[] = []

    for (const plugin of this.plugins.values()) {
      for (const tool of plugin.tools) {
        // Return tools with qualified names (namespace:toolName)
        tools.push({
          ...tool,
          name: this.getQualifiedToolName(plugin.namespace, tool.name),
        })
      }
    }

    return tools
  }

  /**
   * Get a specific tool definition
   *
   * @param toolName - Tool name (qualified or unqualified)
   * @returns Tool definition or undefined if not found
   */
  getTool(toolName: string): ToolDefinition | undefined {
    const entry = this.toolIndex.get(toolName)
    if (!entry) return undefined

    return {
      ...entry.tool,
      name: this.getQualifiedToolName(entry.plugin.namespace, entry.tool.name),
    }
  }

  /**
   * Execute a tool by name
   *
   * @param toolName - Tool name (qualified or unqualified)
   * @param args - Tool arguments
   * @returns Tool execution result
   * @throws {ToolExecutionError} If tool not found or execution fails
   */
  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    // Look up tool in index
    const entry = this.toolIndex.get(toolName)
    if (!entry) {
      throw new ToolExecutionError(`Tool "${toolName}" not found`, toolName)
    }

    const { plugin, tool } = entry

    try {
      // Execute tool via plugin
      const result = await plugin.execute(tool.name, args)
      return result
    } catch (error) {
      throw new ToolExecutionError(
        `Tool execution failed: ${error instanceof Error ? error.message : String(error)}`,
        toolName,
        error instanceof Error ? error : undefined
      )
    }
  }

  /**
   * Unregister a plugin and clean up its tools
   *
   * @param namespace - Plugin namespace to unregister
   * @returns true if plugin was found and removed, false otherwise
   */
  unregister(namespace: string): boolean {
    const plugin = this.plugins.get(namespace)
    if (!plugin) {
      return false
    }

    // Remove from plugin map
    this.plugins.delete(namespace)

    // Remove all tools from index
    for (const tool of plugin.tools) {
      const qualifiedName = this.getQualifiedToolName(namespace, tool.name)
      this.toolIndex.delete(qualifiedName)

      // Also remove unqualified name if it points to this plugin
      const unqualifiedEntry = this.toolIndex.get(tool.name)
      if (unqualifiedEntry?.plugin === plugin) {
        this.toolIndex.delete(tool.name)
      }
    }

    return true
  }

  /**
   * Destroy all plugins and clear registry
   *
   * Calls destroy() on all plugins that implement it, then clears all state.
   * Errors during destroy are logged but don't prevent cleanup.
   */
  async destroy(): Promise<void> {
    const destroyPromises: Promise<void>[] = []

    for (const plugin of this.plugins.values()) {
      if (plugin.destroy) {
        destroyPromises.push(
          plugin.destroy().catch((error) => {
            console.error(`Error destroying plugin ${plugin.namespace}:`, error)
          })
        )
      }
    }

    // Wait for all destroy calls to complete
    await Promise.all(destroyPromises)

    // Clear all state
    this.plugins.clear()
    this.toolIndex.clear()
  }

  /**
   * Get the number of registered plugins
   */
  get size(): number {
    return this.plugins.size
  }

  /**
   * Get the total number of available tools
   */
  get toolCount(): number {
    let count = 0
    for (const plugin of this.plugins.values()) {
      count += plugin.tools.length
    }
    return count
  }

  /**
   * Create a qualified tool name (namespace_toolName)
   *
   * Uses underscore as separator to comply with Anthropic's tool naming requirements:
   * Tool names must match pattern ^[a-zA-Z0-9_-]{1,128}$ (no colons allowed)
   */
  private getQualifiedToolName(namespace: string, toolName: string): string {
    return `${namespace}_${toolName}`
  }
}
