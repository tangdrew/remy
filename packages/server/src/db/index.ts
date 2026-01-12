/**
 * Database exports for Remy Server
 *
 * This module exports the Drizzle ORM schema and client utilities.
 */

// Postgres client (main database)
export type { ServerDatabase } from './drizzle-client'
export { createDrizzleDatabase } from './drizzle-client'

// Schema (Postgres)
export * from './drizzle-schema'
