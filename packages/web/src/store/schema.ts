/**
 * LiveStore Schema for Remy Web Client
 *
 * Imports authoritative schema from hub to ensure sync compatibility.
 *
 * The hub schema is the single source of truth for all LiveStore events and tables.
 * By importing directly, we ensure:
 * 1. Schema compatibility for LiveStore sync
 * 2. Support for all entity types (threads, messages, tool_calls, approvals, workers, schedules, clients, etc.)
 * 3. No drift between hub and client schemas
 *
 * See packages/hub/src/db/schema.ts for the complete schema definition.
 */

export { events, schema, tables } from "@remy/hub/db";

// Re-export types for convenience
export type {
  HubEvents as WebEvents,
  HubSchema as WebSchema,
  HubTables as WebTables,
} from "@remy/hub/db/schema";
