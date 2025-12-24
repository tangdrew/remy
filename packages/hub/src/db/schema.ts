/**
 * LiveStore Schema for Remy Hub
 *
 * ⚠️ AUTHORITATIVE SCHEMA - This is the source of truth for all clients.
 *
 * Event-sourced database schema using LiveStore.
 * All writes go through events that are materialized into SQLite state.
 *
 * ## For Client Implementations
 *
 * To ensure schema compatibility and enable LiveStore sync, clients MUST either:
 * 1. Import this schema directly: `import { events, tables, schema } from '@remy/hub/db'`
 * 2. Replicate ALL events and tables exactly (not recommended - prone to drift)
 *
 * All events use `Events.synced()` to enable cross-client synchronization.
 * All materializers use `.onConflict('id', 'replace')` for idempotent event replay.
 *
 * ## Schema Completeness
 *
 * This schema includes ALL entity types managed by the hub:
 * - Threads, Messages (conversation data)
 * - Tool Calls, Approvals (agent execution)
 * - Workers, Clients (connected entities)
 * - Schedules (cron tasks)
 * - Client Subscriptions (thread subscriptions)
 * - Session Mappings (DEPRECATED - backwards compatibility only)
 *
 * If a client has a partial schema, sync will FAIL when hub emits events
 * for entity types not defined in the client schema.
 */

import { Events, makeSchema, Schema, State } from "@livestore/livestore";

// ============================================================================
// EVENTS
// ============================================================================

export const events = {
  // Thread Events
  threadCreated: Events.synced({
    name: "v1.ThreadCreated",
    schema: Schema.Struct({
      id: Schema.String,
      title: Schema.optional(Schema.String),
      status: Schema.String,
      source_type: Schema.String,
      source_id: Schema.optional(Schema.String),
      created_at: Schema.String,
      updated_at: Schema.String,
    }),
  }),

  threadUpdated: Events.synced({
    name: "v1.ThreadUpdated",
    schema: Schema.Struct({
      id: Schema.String,
      title: Schema.optional(Schema.String),
      status: Schema.optional(Schema.String),
      updated_at: Schema.String,
    }),
  }),

  threadDeleted: Events.synced({
    name: "v1.ThreadDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Message Events
  messageCreated: Events.synced({
    name: "v1.MessageCreated",
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      role: Schema.String,
      content: Schema.String,
      created_at: Schema.String,
    }),
  }),

  messageDeleted: Events.synced({
    name: "v1.MessageDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Tool Call Events
  toolCallCreated: Events.synced({
    name: "v1.ToolCallCreated",
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      tool: Schema.String,
      arguments: Schema.String, // JSON string
      worker_id: Schema.optional(Schema.String),
      status: Schema.String,
      result: Schema.optional(Schema.String), // JSON string
      error: Schema.optional(Schema.String), // JSON string
      started_at: Schema.optional(Schema.String),
      completed_at: Schema.optional(Schema.String),
      created_at: Schema.String,
    }),
  }),

  toolCallUpdated: Events.synced({
    name: "v1.ToolCallUpdated",
    schema: Schema.Struct({
      id: Schema.String,
      worker_id: Schema.optional(Schema.String),
      status: Schema.optional(Schema.String),
      result: Schema.optional(Schema.String), // JSON string
      error: Schema.optional(Schema.String), // JSON string
      started_at: Schema.optional(Schema.String),
      completed_at: Schema.optional(Schema.String),
    }),
  }),

  toolCallDeleted: Events.synced({
    name: "v1.ToolCallDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Approval Events
  approvalCreated: Events.synced({
    name: "v1.ApprovalCreated",
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      call_id: Schema.String,
      tool: Schema.String,
      arguments: Schema.String, // JSON string
      summary: Schema.optional(Schema.String),
      status: Schema.String,
      decided_by: Schema.optional(Schema.String),
      decided_at: Schema.optional(Schema.String),
      expires_at: Schema.optional(Schema.String),
      created_at: Schema.String,
    }),
  }),

  approvalUpdated: Events.synced({
    name: "v1.ApprovalUpdated",
    schema: Schema.Struct({
      id: Schema.String,
      status: Schema.optional(Schema.String),
      decided_by: Schema.optional(Schema.String),
      decided_at: Schema.optional(Schema.String),
    }),
  }),

  approvalDeleted: Events.synced({
    name: "v1.ApprovalDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Worker Events
  workerRegistered: Events.synced({
    name: "v1.WorkerRegistered",
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      secret_hash: Schema.String,
      platform: Schema.optional(Schema.String), // JSON string
      capabilities: Schema.optional(Schema.String), // JSON string array
      tools: Schema.optional(Schema.String), // JSON string
      status: Schema.String,
      last_heartbeat: Schema.optional(Schema.String),
      created_at: Schema.String,
    }),
  }),

  workerUpdated: Events.synced({
    name: "v1.WorkerUpdated",
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      platform: Schema.optional(Schema.String), // JSON string
      capabilities: Schema.optional(Schema.String), // JSON string array
      tools: Schema.optional(Schema.String), // JSON string
      status: Schema.optional(Schema.String),
      last_heartbeat: Schema.optional(Schema.String),
    }),
  }),

  workerDeleted: Events.synced({
    name: "v1.WorkerDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Schedule Events
  scheduleCreated: Events.synced({
    name: "v1.ScheduleCreated",
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      cron: Schema.String,
      enabled: Schema.Boolean,
      prompt: Schema.String,
      thread_title_template: Schema.optional(Schema.String),
      allowed_tools: Schema.optional(Schema.String), // JSON string array
      next_run_at: Schema.optional(Schema.String),
      last_run_at: Schema.optional(Schema.String),
      created_at: Schema.String,
    }),
  }),

  scheduleUpdated: Events.synced({
    name: "v1.ScheduleUpdated",
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      cron: Schema.optional(Schema.String),
      enabled: Schema.optional(Schema.Boolean),
      prompt: Schema.optional(Schema.String),
      thread_title_template: Schema.optional(Schema.String),
      allowed_tools: Schema.optional(Schema.String), // JSON string array
      next_run_at: Schema.optional(Schema.String),
      last_run_at: Schema.optional(Schema.String),
    }),
  }),

  scheduleDeleted: Events.synced({
    name: "v1.ScheduleDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Client Events
  clientRegistered: Events.synced({
    name: "v1.ClientRegistered",
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      secret_hash: Schema.String,
      created_at: Schema.String,
    }),
  }),

  clientDeleted: Events.synced({
    name: "v1.ClientDeleted",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Client Subscription Events
  clientSubscriptionCreated: Events.synced({
    name: "v1.ClientSubscriptionCreated",
    schema: Schema.Struct({
      client_id: Schema.String,
      thread_id: Schema.String,
      subscribed_at: Schema.String,
    }),
  }),

  clientSubscriptionDeleted: Events.synced({
    name: "v1.ClientSubscriptionDeleted",
    schema: Schema.Struct({
      client_id: Schema.String,
      thread_id: Schema.String,
    }),
  }),

  // DEPRECATED: Session mapping events - no longer used after AI SDK migration
  // Kept for backwards compatibility with existing data
  sessionLinked: Events.synced({
    name: "v1.SessionLinked",
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      opencode_session_id: Schema.String,
      created_at: Schema.String,
      updated_at: Schema.String,
    }),
  }),

  sessionUnlinked: Events.synced({
    name: "v1.SessionUnlinked",
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),
};

// ============================================================================
// STATE (SQLite Tables)
// ============================================================================

export const tables = {
  threads: State.SQLite.table({
    name: "threads",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      title: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: "active" }),
      source_type: State.SQLite.text(),
      source_id: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.text(),
      updated_at: State.SQLite.text(),
    },
  }),

  messages: State.SQLite.table({
    name: "messages",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text(),
      role: State.SQLite.text(),
      content: State.SQLite.text(),
      created_at: State.SQLite.text(),
    },
  }),

  tool_calls: State.SQLite.table({
    name: "tool_calls",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text(),
      tool: State.SQLite.text(),
      arguments: State.SQLite.text(), // JSON string
      worker_id: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: "pending" }),
      result: State.SQLite.text({ nullable: true }), // JSON string
      error: State.SQLite.text({ nullable: true }), // JSON string
      started_at: State.SQLite.text({ nullable: true }),
      completed_at: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.text(),
    },
  }),

  approvals: State.SQLite.table({
    name: "approvals",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text(),
      call_id: State.SQLite.text(),
      tool: State.SQLite.text(),
      arguments: State.SQLite.text(), // JSON string
      summary: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: "pending" }),
      decided_by: State.SQLite.text({ nullable: true }),
      decided_at: State.SQLite.text({ nullable: true }),
      expires_at: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.text(),
    },
  }),

  workers: State.SQLite.table({
    name: "workers",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text({ nullable: true }),
      secret_hash: State.SQLite.text(),
      platform: State.SQLite.text({ nullable: true }), // JSON string
      capabilities: State.SQLite.text({ nullable: true }), // JSON string array
      tools: State.SQLite.text({ nullable: true }), // JSON string
      status: State.SQLite.text({ default: "offline" }),
      last_heartbeat: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.text(),
    },
  }),

  schedules: State.SQLite.table({
    name: "schedules",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text(),
      cron: State.SQLite.text(),
      enabled: State.SQLite.boolean({ default: true }),
      prompt: State.SQLite.text(),
      thread_title_template: State.SQLite.text({ nullable: true }),
      allowed_tools: State.SQLite.text({ nullable: true }), // JSON string array
      next_run_at: State.SQLite.text({ nullable: true }),
      last_run_at: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.text(),
    },
  }),

  clients: State.SQLite.table({
    name: "clients",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text({ nullable: true }),
      secret_hash: State.SQLite.text(),
      created_at: State.SQLite.text(),
    },
  }),

  client_subscriptions: State.SQLite.table({
    name: "client_subscriptions",
    columns: {
      client_id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text(),
      subscribed_at: State.SQLite.text(),
    },
  }),

  // DEPRECATED: Session mappings table - no longer used after AI SDK migration
  // Kept for backwards compatibility with existing data
  session_mappings: State.SQLite.table({
    name: "session_mappings",
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text(),
      opencode_session_id: State.SQLite.text(),
      created_at: State.SQLite.text(),
      updated_at: State.SQLite.text(),
    },
  }),
};

// ============================================================================
// MATERIALIZERS
// ============================================================================

const materializers = State.SQLite.materializers(events, {
  // Thread Materializers
  // Use onConflict('replace') to handle event replays and multi-client scenarios
  "v1.ThreadCreated": (payload) =>
    tables.threads.insert(payload).onConflict("id", "replace"),
  "v1.ThreadUpdated": ({ id, ...updates }) =>
    tables.threads.update(updates).where({ id }),
  "v1.ThreadDeleted": ({ id }) => tables.threads.delete().where({ id }),

  // Message Materializers
  // Use onConflict('replace') to handle event replays and multi-client scenarios
  "v1.MessageCreated": (payload) =>
    tables.messages.insert(payload).onConflict("id", "replace"),
  "v1.MessageDeleted": ({ id }) => tables.messages.delete().where({ id }),

  // Tool Call Materializers
  // Use onConflict('replace') to handle event replays and multi-client scenarios
  "v1.ToolCallCreated": (payload) =>
    tables.tool_calls.insert(payload).onConflict("id", "replace"),
  "v1.ToolCallUpdated": ({ id, ...updates }) =>
    tables.tool_calls.update(updates).where({ id }),
  "v1.ToolCallDeleted": ({ id }) => tables.tool_calls.delete().where({ id }),

  // Approval Materializers
  // Use onConflict('replace') to handle event replays and multi-client scenarios
  "v1.ApprovalCreated": (payload) =>
    tables.approvals.insert(payload).onConflict("id", "replace"),
  "v1.ApprovalUpdated": ({ id, ...updates }) =>
    tables.approvals.update(updates).where({ id }),
  "v1.ApprovalDeleted": ({ id }) => tables.approvals.delete().where({ id }),

  // Worker Materializers
  // Use onConflict('replace') to handle worker reconnections gracefully
  "v1.WorkerRegistered": (payload) =>
    tables.workers.insert(payload).onConflict("id", "replace"),
  "v1.WorkerUpdated": ({ id, ...updates }) =>
    tables.workers.update(updates).where({ id }),
  "v1.WorkerDeleted": ({ id }) => tables.workers.delete().where({ id }),

  // Schedule Materializers
  // Use onConflict('replace') to handle event replays and multi-client scenarios
  "v1.ScheduleCreated": (payload) =>
    tables.schedules.insert(payload).onConflict("id", "replace"),
  "v1.ScheduleUpdated": ({ id, ...updates }) =>
    tables.schedules.update(updates).where({ id }),
  "v1.ScheduleDeleted": ({ id }) => tables.schedules.delete().where({ id }),

  // Client Materializers
  // Use onConflict('replace') to handle client reconnections gracefully
  "v1.ClientRegistered": (payload) =>
    tables.clients.insert(payload).onConflict("id", "replace"),
  "v1.ClientDeleted": ({ id }) => tables.clients.delete().where({ id }),

  // Client Subscription Materializers
  // Use onConflict('replace') since client_id is the primary key
  // Note: This table design allows only one subscription per client (should probably be composite key)
  "v1.ClientSubscriptionCreated": (payload) =>
    tables.client_subscriptions
      .insert(payload)
      .onConflict("client_id", "replace"),
  "v1.ClientSubscriptionDeleted": ({ client_id, thread_id }) =>
    tables.client_subscriptions.delete().where({ client_id, thread_id }),

  // DEPRECATED: Session Mapping Materializers - no longer used after AI SDK migration
  "v1.SessionLinked": (payload) =>
    tables.session_mappings.insert(payload).onConflict("id", "replace"),
  "v1.SessionUnlinked": ({ id }) =>
    tables.session_mappings.delete().where({ id }),
});

// ============================================================================
// SCHEMA EXPORT
// ============================================================================

const state = State.SQLite.makeState({ tables, materializers });

export const schema = makeSchema({ events, state });

// Export types for use in queries
export type HubSchema = typeof schema;
export type HubEvents = typeof events;
export type HubTables = typeof tables;
