/**
 * Drizzle Database Client for Remy Server (Postgres)
 *
 * Provides Postgres database connection using the postgres package.
 */

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './drizzle-schema'

/**
 * Create a Drizzle database instance using Postgres
 *
 * @param connectionString - Postgres connection string (defaults to DATABASE_URL env var)
 * @returns Drizzle database instance
 *
 * @example
 * ```typescript
 * const db = createDrizzleDatabase();
 *
 * // Query threads
 * const threads = await db.select().from(schema.threads);
 *
 * // Transaction
 * await db.transaction(async (tx) => {
 *   await tx.insert(schema.threads).values({ ... });
 *   await tx.insert(schema.messages).values({ ... });
 * });
 * ```
 */
export function createDrizzleDatabase(connectionString?: string) {
  const connStr = connectionString || process.env.DATABASE_URL
  if (!connStr) {
    throw new Error('DATABASE_URL environment variable is required')
  }
  const client = postgres(connStr)
  return drizzle(client, { schema })
}

export type ServerDatabase = ReturnType<typeof createDrizzleDatabase>

// Re-export schema for convenience
export * from './drizzle-schema'
