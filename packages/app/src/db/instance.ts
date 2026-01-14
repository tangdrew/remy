/**
 * Database Singleton for App
 *
 * Centralized database instance management. All query modules import getDb()
 * from here instead of maintaining their own global state.
 *
 * Usage:
 *   // In app initialization
 *   import { initDb } from '~/db/instance'
 *   const db = drizzle(client)
 *   initDb(db)
 *
 *   // In query modules
 *   import { getDb } from '~/db/instance'
 *   const db = getDb()
 *
 *   // In tests
 *   import { resetDb } from '~/db/instance'
 *   afterEach(() => { resetDb() })
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// Type for our database instance
export type AppDatabase = ReturnType<typeof drizzle>;

let _db: AppDatabase | null = null;

/**
 * Initialize the database singleton.
 * Must be called once at application startup before any queries.
 */
export function initDb(db: AppDatabase): void {
	if (_db !== null) {
		console.warn(
			"[db] Database already initialized, replacing existing instance",
		);
	}
	_db = db;
}

/**
 * Get the database instance.
 * If not initialized, creates a new instance using DATABASE_URL.
 */
export function getDb(): AppDatabase {
	if (!_db) {
		const connectionString =
			process.env.DATABASE_URL ||
			"postgresql://postgres:password@localhost:5432/remy";
		const client = postgres(connectionString);
		_db = drizzle(client);
	}
	return _db;
}

/**
 * Reset the database singleton.
 * Used in tests to ensure clean state between test runs.
 */
export function resetDb(): void {
	_db = null;
}

/**
 * Check if database has been initialized.
 * Useful for conditional logic during startup.
 */
export function isDbInitialized(): boolean {
	return _db !== null;
}
