/**
 * Database schema exports for browser-compatible use
 *
 * This module exports only the schema definitions without Node.js dependencies.
 * Use @remy/hub/db for the full client with Node.js adapter.
 * Use @remy/hub/db/schema for browser-compatible schema-only exports.
 *
 * NOTE: reset.ts is NOT exported here because it uses Node.js fs module.
 * To use the reset utility, run directly:
 *   bun run packages/hub/src/db/reset.ts
 */

// Drizzle schema (new, for migration)
export type { HubDatabase } from './drizzle-client.ts'
export { createDrizzleDatabase } from './drizzle-client.ts'
export * from './drizzle-schema.ts'

// LiveStore schema (current, will be deprecated)
export type { HubEvents, HubSchema, HubTables } from './schema.ts'
export { events, schema, tables } from './schema.ts'
