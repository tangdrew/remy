import { makeAdapter } from '@livestore/adapter-node'
import { createStorePromise } from '@livestore/livestore'
import { schema } from './schema.ts'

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
 * @example
 * ```typescript
 * import { createStore } from '@remy/hub'
 *
 * const store = await createStore('./data')
 * ```
 */
export async function createStore(dataDir?: string): Promise<Store> {
  // Create the Node.js adapter with filesystem storage
  // If dataDir is undefined, it will use in-memory storage
  const adapter = makeAdapter({
    storage: dataDir ? { type: 'fs', baseDirectory: dataDir } : { type: 'in-memory' },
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
export async function getStore(dataDir?: string): Promise<Store> {
  if (!defaultInstance) {
    defaultInstance = await createStore(dataDir)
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

/**
 * Commit an event to the store
 *
 * This is a simple wrapper around store.commit() that provides
 * a consistent async interface. LiveStore automatically persists
 * events to the eventlog database, which the sync server reads
 * directly.
 *
 * @param store - The store instance
 * @param event - The event to commit (from events.*)
 */
export async function commitWithSync(
  store: Store,
  // biome-ignore lint/suspicious/noExplicitAny: LiveStore event type is complex
  event: any,
): Promise<void> {
  // Commit to LiveStore - events are automatically persisted to the eventlog
  // The sync server reads directly from the eventlog database
  await store.commit(event)
}
