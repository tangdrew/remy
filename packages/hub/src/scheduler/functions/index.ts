/**
 * Built-in scheduled functions
 *
 * Provides default scheduled functions that can be used in schedule definitions.
 * These functions are registered at startup via registerBuiltinFunctions().
 */

import { functionRegistry } from '../function-registry.js'

/**
 * Register all built-in functions with the global registry
 *
 * Call this during application startup to make built-in functions available.
 */
export function registerBuiltinFunctions(): void {
  // Placeholder: obsidian.syncTasks
  functionRegistry.register({
    name: 'obsidian.syncTasks',
    description: 'Sync tasks from Obsidian vault',
    configSchema: {
      type: 'object',
      properties: {
        vaultPath: { type: 'string', description: 'Path to Obsidian vault' },
      },
    },
    handler: async (config?: { vaultPath?: string }) => {
      console.log('[scheduler/functions] obsidian.syncTasks called with:', config)
      // TODO: Implement actual Obsidian sync
      return { synced: 0, message: 'Not yet implemented' }
    },
  })

  // Placeholder: tasks.cleanup
  functionRegistry.register({
    name: 'tasks.cleanup',
    description: 'Clean up completed tasks older than specified days',
    configSchema: {
      type: 'object',
      properties: {
        olderThanDays: { type: 'number', description: 'Delete tasks older than this many days' },
      },
    },
    handler: async (config?: { olderThanDays?: number }) => {
      const days = config?.olderThanDays ?? 30
      console.log(
        `[scheduler/functions] tasks.cleanup called, cleaning tasks older than ${days} days`
      )
      // TODO: Implement actual cleanup
      return { deleted: 0, message: 'Not yet implemented' }
    },
  })

  console.log(
    '[scheduler/functions] Registered built-in functions:',
    functionRegistry
      .list()
      .map((f) => f.name)
      .join(', ')
  )
}
