/**
 * Database Singleton
 *
 * Centralized database instance management. All query modules import getDb()
 * from here instead of maintaining their own global state.
 *
 * Usage:
 *   // In app initialization (e.g., dev.ts)
 *   import { initDb } from '@remy/hub/db/instance'
 *   const db = createDrizzleDatabase()
 *   initDb(db)
 *
 *   // In query modules
 *   import { getDb } from '../instance'
 *   const db = getDb()
 *
 *   // In tests
 *   import { initTestDb, resetDb } from '@remy/hub/db/test-utils'
 *   beforeEach(async () => { await initTestDb() })
 *   afterEach(() => { resetDb() })
 */

import type { HubDatabase } from './drizzle-client'

let _db: HubDatabase | null = null

/**
 * Initialize the database singleton.
 * Must be called once at application startup before any queries.
 */
export function initDb(db: HubDatabase): void {
  if (_db !== null) {
    console.warn('[db] Database already initialized, replacing existing instance')
  }
  _db = db
}

/**
 * Get the database instance.
 * Throws if database hasn't been initialized.
 */
export function getDb(): HubDatabase {
  if (!_db) {
    throw new Error(
      'Database not initialized. Call initDb() at application startup, or initTestDb() in tests.'
    )
  }
  return _db
}

/**
 * Reset the database singleton.
 * Used in tests to ensure clean state between test runs.
 */
export function resetDb(): void {
  _db = null
}

/**
 * Check if database has been initialized.
 * Useful for conditional logic during startup.
 */
export function isDbInitialized(): boolean {
  return _db !== null
}
