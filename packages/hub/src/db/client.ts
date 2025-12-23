import { makeAdapter } from '@livestore/adapter-node'
import type { SyncOptions } from '@livestore/common'
import { createStorePromise } from '@livestore/livestore'
import { events, schema, tables } from './schema.ts'

// Re-export schema parts for use in query functions
export { events, schema, tables } from './schema.ts'

/**
 * LiveStore client for Remy Hub
 *
 * Manages the event-sourced database that stores:
 * - Threads and messages
 * - Tool calls and approvals
 * - Worker and client registrations
 * - Scheduled task definitions
 */

/**
 * Store type from LiveStore
 */
export type Store = Awaited<ReturnType<typeof createStorePromise<typeof schema>>>

/**
 * Create a new store instance
 * @param dataDir - Directory for persistent storage, or undefined for in-memory
 * @param syncOptions - Optional sync configuration for LiveStore sync backend.
 *                      Use createHubSync().syncOptions to enable Durable Streams persistence.
 * @example
 * ```typescript
 * import { createStore, createHubSync } from '@remy/hub'
 *
 * // With sync enabled:
 * const sync = createHubSync({ ... })
 * const store = await createStore('./data', sync.syncOptions)
 *
 * // Without sync (local only):
 * const store = await createStore('./data')
 * ```
 */
export async function createStore(dataDir?: string, syncOptions?: SyncOptions): Promise<Store> {
  // Create the Node.js adapter with filesystem storage
  // If dataDir is undefined, it will use in-memory storage
  const adapter = makeAdapter({
    storage: dataDir ? { type: 'fs', baseDirectory: dataDir } : { type: 'in-memory' },
    sync: syncOptions,
  })

  // Create and initialize the store
  const store = await createStorePromise({
    schema,
    adapter,
    storeId: 'remy-hub',
  })

  return store
}

/**
 * Singleton instance for simple usage
 */
let defaultInstance: Store | null = null

/**
 * Get or create the default store instance
 */
export async function getStore(dataDir?: string, syncOptions?: SyncOptions): Promise<Store> {
  if (!defaultInstance) {
    defaultInstance = await createStore(dataDir, syncOptions)
  }
  return defaultInstance
}

/**
 * Set the default store instance
 * Use this to ensure all query functions use the same store instance
 */
export function setStore(store: Store): void {
  defaultInstance = store
}

/**
 * Get the current store instance
 * Throws if not initialized
 */
export function getCurrentStore(): Store {
  if (!defaultInstance) {
    throw new Error('Store not initialized. Call getStore() first.')
  }
  return defaultInstance
}

/**
 * Safely get the first element from a query result array
 * Use this instead of .first() which throws on empty results
 *
 * @param rows - Query result array
 * @returns First element or null if empty
 */
export function firstOrNull<T>(rows: readonly T[]): T | null {
  return rows.length > 0 ? (rows[0] as T) : null
}
