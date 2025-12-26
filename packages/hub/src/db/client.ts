/**
 * Database Client for Remy Hub
 *
 * Re-exports Drizzle client for backward compatibility with code
 * that previously used LiveStore.
 */

export { createDrizzleDatabase, type HubDatabase } from './drizzle-client.ts'

// Re-export schema for convenience (some files import tables from here)
export * from './drizzle-schema.ts'

/**
 * Legacy Store type alias for backward compatibility.
 * This allows files that imported Store to continue working.
 */
export type Store = import('./drizzle-client.ts').HubDatabase
