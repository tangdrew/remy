/**
 * Drizzle Database Client for Remy Hub
 *
 * Provides database connection and transaction support.
 * Phase 2 of migration plan: Hub Database Migration to Drizzle
 */

import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import * as schema from './drizzle-schema'

/**
 * Create a Drizzle database instance using Bun's native SQLite
 *
 * @param dbPath - Path to SQLite database file
 * @returns Drizzle database instance
 *
 * @example
 * ```typescript
 * const db = createDrizzleDatabase('./data/hub.db');
 *
 * // Query threads
 * const threads = db.select().from(schema.threads).all();
 *
 * // Transaction
 * db.transaction((tx) => {
 *   tx.insert(schema.threads).values({ ... });
 *   tx.insert(schema.outbox).values({ ... });
 * });
 * ```
 */
export function createDrizzleDatabase(dbPath: string) {
  const sqlite = new Database(dbPath, { create: true })

  // Enable WAL mode for better concurrency
  sqlite.run('PRAGMA journal_mode = WAL')

  // Enable foreign keys
  sqlite.run('PRAGMA foreign_keys = ON')

  return drizzle(sqlite, { schema })
}

export type HubDatabase = ReturnType<typeof createDrizzleDatabase>

// Re-export schema for convenience
export * from './drizzle-schema'
