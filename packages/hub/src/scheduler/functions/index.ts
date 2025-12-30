/**
 * Built-in scheduled functions
 *
 * Provides default scheduled functions that can be used in schedule definitions.
 * These functions are registered at startup via registerBuiltinFunctions().
 */

import { functionRegistry } from '../function-registry.js'
import {
  ObsidianTasksSyncEngine,
  createSyncEngineConfig,
  type SyncResult,
} from '../../plugins/obsidian-tasks/sync.js'
import type { ObsidianConfig } from '@remy/tools/obsidian/types'
import type { HubDatabase } from '../../db/drizzle-client.js'

/**
 * Module-level state for injected dependencies
 * Set via setFunctionContext() before functions are called
 */
let _db: HubDatabase | null = null
let _obsidianConfig: ObsidianConfig | null = null

/**
 * Set the context for scheduled functions
 * Must be called during startup before any functions execute
 */
export function setFunctionContext(db: HubDatabase, obsidianConfig?: ObsidianConfig): void {
  _db = db
  _obsidianConfig = obsidianConfig ?? null
  console.log('[scheduler/functions] Context set:', {
    hasDb: !!_db,
    hasObsidianConfig: !!_obsidianConfig,
  })
}

/**
 * Register all built-in functions with the global registry
 *
 * Call this during application startup to make built-in functions available.
 */
export function registerBuiltinFunctions(): void {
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

      if (!_obsidianConfig) {
        throw new Error('Obsidian not configured. Set obsidianConfig via setFunctionContext().')
      }

      const syncConfig = createSyncEngineConfig(_obsidianConfig)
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

      // TODO: Implement actual cleanup query
      // For now, return 0 deleted as we need to add the tasks table query
      console.log(
        `[scheduler/functions] tasks.cleanup: would delete tasks older than ${cutoff.toISOString()}`
      )

      // Placeholder - actual implementation needs:
      // import { tasks } from '../../db/drizzle-schema.js'
      // const result = await _db.delete(tasks)
      //   .where(and(
      //     inArray(tasks.status, statuses),
      //     lt(tasks.completedAt, cutoff.toISOString())
      //   ))
      //   .run()
      // return { deletedCount: result.changes }

      return { deletedCount: 0 }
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
