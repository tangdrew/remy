/**
 * Database schema exports for browser-compatible use
 *
 * This module exports only the schema definitions without Node.js dependencies.
 * Use @remy/hub/db for the full client with Node.js adapter.
 * Use @remy/hub/db/schema for browser-compatible schema-only exports.
 */

export type { HubEvents, HubSchema, HubTables } from './schema.ts'
export { events, schema, tables } from './schema.ts'
