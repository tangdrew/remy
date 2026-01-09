/**
 * Zero Schema for Remy Web Client
 * 
 * Manually maintained schema for client-side Zero sync.
 * Must match the server-side Drizzle schema in packages/hub/src/db/drizzle-schema.ts
 * 
 * Note: This is NOT auto-generated. Update manually when schema changes.
 */

import type { ReadonlyJSONValue, Row } from "@rocicorp/zero"
import { createBuilder } from "@rocicorp/zero"

const threadsTable = {
  name: "threads",
  columns: {
    id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    title: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    status: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    source_type: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    source_id: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    is_title_generated: {
      type: "boolean",
      optional: true,
      customType: null as unknown as boolean
    },
    tool_config: {
      type: "json",
      optional: true,
      customType: null as unknown as ReadonlyJSONValue
    },
    created_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    updated_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    }
  },
  primaryKey: ["id"]
} as const

const messagesTable = {
  name: "messages",
  columns: {
    id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    thread_id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    role: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    content: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    status: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    error: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    created_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    }
  },
  primaryKey: ["id"]
} as const

const messagePartsTable = {
  name: "messageParts",
  columns: {
    id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    message_id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    part_index: {
      type: "number",
      optional: false,
      customType: null as unknown as number
    },
    type: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    status: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    content: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    tool_call_id: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    tool_name: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    tool_arguments: {
      type: "json",
      optional: true,
      customType: null as unknown as ReadonlyJSONValue
    },
    tool_result: {
      type: "json",
      optional: true,
      customType: null as unknown as ReadonlyJSONValue
    },
    tool_error: {
      type: "json",
      optional: true,
      customType: null as unknown as ReadonlyJSONValue
    },
    worker_id: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    started_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    completed_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    created_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    }
  },
  primaryKey: ["id"],
  serverName: "message_parts"
} as const

const tasksTable = {
  name: "tasks",
  columns: {
    id: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    source: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    source_id: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    title: {
      type: "string",
      optional: false,
      customType: null as unknown as string
    },
    description: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    status: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    priority: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    due_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    scheduled_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    project: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    tags: {
      type: "json",
      optional: true,
      customType: null as unknown as ReadonlyJSONValue
    },
    obsidian_file: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    obsidian_line: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    obsidian_checksum: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    obsidian_synced_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    thread_id: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    agent_actionable: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    sort_order: {
      type: "string",
      optional: true,
      customType: null as unknown as string
    },
    completed_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    created_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    },
    updated_at: {
      type: "number",
      optional: true,
      customType: null as unknown as number
    }
  },
  primaryKey: ["id"]
} as const

/**
 * The Zero schema object.
 * Defines tables for client-side Zero sync.
 */
export const schema = {
  tables: {
    threads: threadsTable,
    messages: messagesTable,
    messageParts: messagePartsTable,
    tasks: tasksTable
  },
  relationships: {},
  enableLegacyQueries: false,
  enableLegacyMutators: false
} as const

/**
 * Represents the Zero schema type.
 */
export type Schema = typeof schema

/**
 * Represents a row from the "threads" table.
 */
export type Thread = Row["threads"]

/**
 * Represents a row from the "messages" table.
 */
export type Message = Row["messages"]

/**
 * Represents a row from the "message_parts" table.
 */
export type MessagePart = Row["messageParts"]

/**
 * Represents a row from the "tasks" table.
 */
export type Task = Row["tasks"]

/**
 * Represents the ZQL query builder.
 */
export const zql = createBuilder(schema)

/**
 * @deprecated Use `zql` instead.
 */
export const builder = zql

/** Defines the default types for Zero */
declare module '@rocicorp/zero' {
  interface DefaultTypes {
    schema: Schema
  }
}
