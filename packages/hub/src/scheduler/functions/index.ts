/**
 * Built-in scheduled functions
 *
 * Provides default scheduled functions that can be used in schedule definitions.
 * Functions are registered conditionally based on available plugin configurations.
 *
 * Plugin-specific functions (like obsidian.syncTasks) are ONLY registered when
 * the corresponding plugin config is provided via setFunctionContext().
 */

import { and, inArray, lt } from 'drizzle-orm'
import { functionRegistry } from '../function-registry.js'
import {
  ObsidianTasksSyncEngine,
  createSyncEngineConfig,
  type SyncResult,
} from '../../plugins/obsidian-tasks/sync.js'
import type { ObsidianConfig } from '@remy/tools/obsidian/types'
import type { HubDatabase } from '../../db/drizzle-client.js'
import { tasks } from '../../db/drizzle-schema.js'

/**
 * Plugin configurations that can be passed to scheduled functions
 */
export interface PluginConfigs {
  obsidian?: ObsidianConfig
}

/**
 * Module-level state for injected dependencies
 * Set via setFunctionContext() before functions are called
 */
let _db: HubDatabase | null = null
let _pluginConfigs: PluginConfigs = {}

/**
 * Set the context for scheduled functions
 * Must be called during startup before any functions execute
 *
 * @param db - Database instance (required)
 * @param pluginConfigs - Optional plugin configurations
 */
export function setFunctionContext(db: HubDatabase, pluginConfigs?: PluginConfigs): void {
  _db = db
  _pluginConfigs = pluginConfigs ?? {}
  console.log('[scheduler/functions] Context set:', {
    hasDb: !!_db,
    plugins: Object.keys(_pluginConfigs).filter(
      (k) => _pluginConfigs[k as keyof PluginConfigs] !== undefined
    ),
  })
}

/**
 * Register all built-in functions with the global registry
 *
 * Functions are registered conditionally based on available plugin configs:
 * - obsidian.* functions: Only registered if obsidian config is provided
 * - tasks.* functions: Always registered (core functionality)
 *
 * Call this during application startup to make built-in functions available.
 */
export function registerBuiltinFunctions(): void {
  const registered: string[] = []

  // ============================================================================
  // Obsidian Functions (conditional on obsidian config)
  // ============================================================================
  if (_pluginConfigs.obsidian) {
    const obsidianConfig = _pluginConfigs.obsidian

    // obsidian.syncTasks - Sync tasks from Obsidian vault with checksum-based deduplication
    functionRegistry.register({
      name: 'obsidian.syncTasks',
      description:
        'Sync tasks from Obsidian vault to database with checksum-based deduplication. ' +
        'Uses the ObsidianTasksSyncEngine for deterministic, efficient syncing.',
      configSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      handler: async (): Promise<SyncResult> => {
        console.log('[scheduler/functions] obsidian.syncTasks starting')

        if (!_db) {
          throw new Error('Database not initialized. Call setFunctionContext() first.')
        }

        const syncConfig = createSyncEngineConfig(obsidianConfig)
        if (!syncConfig) {
          throw new Error(
            'Obsidian task sync not enabled. Set taskSync.enabled: true in Obsidian config.'
          )
        }

        const engine = new ObsidianTasksSyncEngine(syncConfig, _db)
        const result = await engine.fullSync()

        console.log('[scheduler/functions] obsidian.syncTasks completed:', result)
        return result
      },
    })
    registered.push('obsidian.syncTasks')
  }

  // ============================================================================
  // Core Functions (always registered)
  // ============================================================================

  // tasks.cleanup - Remove old completed/cancelled tasks
  functionRegistry.register({
    name: 'tasks.cleanup',
    description: 'Remove completed and cancelled tasks older than specified days.',
    configSchema: {
      type: 'object',
      properties: {
        olderThanDays: {
          type: 'number',
          description: 'Delete tasks older than this many days',
          default: 30,
        },
        statuses: {
          type: 'array',
          items: { type: 'string' },
          description: 'Task statuses to clean up',
          default: ['done', 'cancelled'],
        },
      },
    },
    handler: async (config?: {
      olderThanDays?: number
      statuses?: string[]
    }): Promise<{ deletedCount: number }> => {
      const days = config?.olderThanDays ?? 30
      const statuses = config?.statuses ?? ['done', 'cancelled']

      console.log(
        `[scheduler/functions] tasks.cleanup starting: older than ${days} days, statuses: ${statuses.join(', ')}`
      )

      if (!_db) {
        throw new Error('Database not initialized. Call setFunctionContext() first.')
      }

      // Calculate cutoff date
      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - days)
      const cutoffIso = cutoff.toISOString()

      console.log(
        `[scheduler/functions] tasks.cleanup: deleting tasks older than ${cutoffIso}`
      )

      // Delete old completed/cancelled tasks
      const result = await _db
        .delete(tasks)
        .where(
          and(inArray(tasks.status, statuses), lt(tasks.completed_at, cutoffIso))
        )

      // Postgres returns rowCount, not changes
      const deletedCount = result.rowCount ?? 0

      console.log(`[scheduler/functions] tasks.cleanup: deleted ${deletedCount} tasks`)
      return { deletedCount }
    },
  })
  registered.push('tasks.cleanup')

  console.log('[scheduler/functions] Registered built-in functions:', registered.join(', '))
}
