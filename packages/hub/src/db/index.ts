/**
 * Database exports for Remy Hub
 *
 * This module exports the Drizzle ORM schema and client utilities.
 *
 * NOTE: reset.ts is NOT exported here because it uses Node.js fs module.
 * To use the reset utility, run directly:
 *   bun run packages/hub/src/db/reset.ts
 */

// Postgres client (main database)
export type { HubDatabase } from './drizzle-client.ts'
export { createDrizzleDatabase } from './drizzle-client.ts'

// Database singleton
export { initDb, getDb, resetDb, isDbInitialized } from './instance.ts'

// Schema (Postgres)
export * from './drizzle-schema.ts'
