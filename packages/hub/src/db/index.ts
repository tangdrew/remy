/**
 * Database exports for Remy Hub
 *
 * This module exports the Drizzle ORM schema and client utilities.
 *
 * NOTE: reset.ts is NOT exported here because it uses Node.js fs module.
 * To use the reset utility, run directly:
 *   bun run packages/hub/src/db/reset.ts
 */

// SQLite client (legacy, for backwards compatibility)
export type { HubDatabase } from './drizzle-client.ts'
export { createDrizzleDatabase } from './drizzle-client.ts'

// Postgres client (for Zero Sync)
export type { Database } from './drizzle-client-pg.ts'
export { createDb } from './drizzle-client-pg.ts'

// Schema (works with both Postgres and SQLite clients)
export * from './drizzle-schema.ts'
