/**
 * LiveStore Schema for Remy Hub
 *
 * Event-sourced database schema using LiveStore.
 * All writes go through events that are materialized into SQLite state.
 */

import { Events, makeSchema, Schema, State } from '@livestore/livestore'

// ============================================================================
// EVENTS
// ============================================================================

const events = {
  // Thread Events
  threadCreated: Events.synced({
    name: 'v1.ThreadCreated',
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
    name: 'v1.ThreadUpdated',
    schema: Schema.Struct({
      id: Schema.String,
      title: Schema.optional(Schema.String),
      status: Schema.optional(Schema.String),
      updated_at: Schema.String,
    }),
  }),

  threadDeleted: Events.synced({
    name: 'v1.ThreadDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Message Events
  messageCreated: Events.synced({
    name: 'v1.MessageCreated',
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      role: Schema.String,
      content: Schema.String,
      created_at: Schema.String,
    }),
  }),

  messageDeleted: Events.synced({
    name: 'v1.MessageDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Tool Call Events
  toolCallCreated: Events.synced({
    name: 'v1.ToolCallCreated',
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
    name: 'v1.ToolCallUpdated',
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
    name: 'v1.ToolCallDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Approval Events
  approvalCreated: Events.synced({
    name: 'v1.ApprovalCreated',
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
    name: 'v1.ApprovalUpdated',
    schema: Schema.Struct({
      id: Schema.String,
      status: Schema.optional(Schema.String),
      decided_by: Schema.optional(Schema.String),
      decided_at: Schema.optional(Schema.String),
    }),
  }),

  approvalDeleted: Events.synced({
    name: 'v1.ApprovalDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Worker Events
  workerRegistered: Events.synced({
    name: 'v1.WorkerRegistered',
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
    name: 'v1.WorkerUpdated',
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
    name: 'v1.WorkerDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Schedule Events
  scheduleCreated: Events.synced({
    name: 'v1.ScheduleCreated',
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
    name: 'v1.ScheduleUpdated',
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
    name: 'v1.ScheduleDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Client Events
  clientRegistered: Events.synced({
    name: 'v1.ClientRegistered',
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      secret_hash: Schema.String,
      created_at: Schema.String,
    }),
  }),

  clientDeleted: Events.synced({
    name: 'v1.ClientDeleted',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),

  // Client Subscription Events
  clientSubscriptionCreated: Events.synced({
    name: 'v1.ClientSubscriptionCreated',
    schema: Schema.Struct({
      client_id: Schema.String,
      thread_id: Schema.String,
      subscribed_at: Schema.String,
    }),
  }),

  clientSubscriptionDeleted: Events.synced({
    name: 'v1.ClientSubscriptionDeleted',
    schema: Schema.Struct({
      client_id: Schema.String,
      thread_id: Schema.String,
    }),
  }),

  // Session Mapping Events
  sessionLinked: Events.synced({
    name: 'v1.SessionLinked',
    schema: Schema.Struct({
      id: Schema.String,
      thread_id: Schema.String,
      opencode_session_id: Schema.String,
      created_at: Schema.String,
      updated_at: Schema.String,
    }),
  }),

  sessionUnlinked: Events.synced({
    name: 'v1.SessionUnlinked',
    schema: Schema.Struct({
      id: Schema.String,
    }),
  }),
}

// ============================================================================
// STATE (SQLite Tables)
// ============================================================================

const tables = {
  threads: State.SQLite.table({
    name: 'threads',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      title: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: 'active' }),
      source_type: State.SQLite.text(),
      source_id: State.SQLite.text({ nullable: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
      updated_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
  }),

  messages: State.SQLite.table({
    name: 'messages',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text({ references: { table: 'threads', column: 'id' } }),
      role: State.SQLite.text(),
      content: State.SQLite.text(),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['thread_id'] }],
  }),

  tool_calls: State.SQLite.table({
    name: 'tool_calls',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text({ references: { table: 'threads', column: 'id' } }),
      tool: State.SQLite.text(),
      arguments: State.SQLite.json(),
      worker_id: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: 'pending' }),
      result: State.SQLite.json({ nullable: true }),
      error: State.SQLite.json({ nullable: true }),
      started_at: State.SQLite.datetime({ nullable: true }),
      completed_at: State.SQLite.datetime({ nullable: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['thread_id'] }, { columns: ['status'] }, { columns: ['worker_id'] }],
  }),

  approvals: State.SQLite.table({
    name: 'approvals',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text({ references: { table: 'threads', column: 'id' } }),
      call_id: State.SQLite.text({ references: { table: 'tool_calls', column: 'id' } }),
      tool: State.SQLite.text(),
      arguments: State.SQLite.json(),
      summary: State.SQLite.text({ nullable: true }),
      status: State.SQLite.text({ default: 'pending' }),
      decided_by: State.SQLite.text({ nullable: true }),
      decided_at: State.SQLite.datetime({ nullable: true }),
      expires_at: State.SQLite.datetime({ nullable: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['thread_id'] }, { columns: ['call_id'] }, { columns: ['status'] }],
  }),

  workers: State.SQLite.table({
    name: 'workers',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text({ nullable: true }),
      secret_hash: State.SQLite.text(),
      platform: State.SQLite.json({ nullable: true }),
      capabilities: State.SQLite.json({ nullable: true }), // JSON array
      tools: State.SQLite.json({ nullable: true }),
      status: State.SQLite.text({ default: 'offline' }),
      last_heartbeat: State.SQLite.datetime({ nullable: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['status'] }],
  }),

  schedules: State.SQLite.table({
    name: 'schedules',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text(),
      cron: State.SQLite.text(),
      enabled: State.SQLite.boolean({ default: true }),
      prompt: State.SQLite.text(),
      thread_title_template: State.SQLite.text({ nullable: true }),
      allowed_tools: State.SQLite.json({ nullable: true }), // JSON array
      next_run_at: State.SQLite.datetime({ nullable: true }),
      last_run_at: State.SQLite.datetime({ nullable: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['enabled'] }, { columns: ['next_run_at'] }],
  }),

  clients: State.SQLite.table({
    name: 'clients',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text({ nullable: true }),
      secret_hash: State.SQLite.text(),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
  }),

  client_subscriptions: State.SQLite.table({
    name: 'client_subscriptions',
    columns: {
      client_id: State.SQLite.text({
        references: { table: 'clients', column: 'id', onDelete: 'CASCADE' },
      }),
      thread_id: State.SQLite.text({
        references: { table: 'threads', column: 'id', onDelete: 'CASCADE' },
      }),
      subscribed_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    primaryKey: ['client_id', 'thread_id'],
    indexes: [{ columns: ['client_id'] }, { columns: ['thread_id'] }],
  }),

  session_mappings: State.SQLite.table({
    name: 'session_mappings',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      thread_id: State.SQLite.text({
        references: { table: 'threads', column: 'id', onDelete: 'CASCADE' },
      }),
      opencode_session_id: State.SQLite.text({ unique: true }),
      created_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
      updated_at: State.SQLite.datetime({ defaultSql: 'CURRENT_TIMESTAMP' }),
    },
    indexes: [{ columns: ['thread_id'] }, { columns: ['opencode_session_id'] }],
  }),
}

// ============================================================================
// MATERIALIZERS
// ============================================================================

const materializers = State.SQLite.materializers(events, {
  // Thread Materializers
  threadCreated: (payload) => tables.threads.insert(payload),

  threadUpdated: ({ id, ...updates }) => tables.threads.update(updates).where({ id }),

  threadDeleted: ({ id }) => tables.threads.delete().where({ id }),

  // Message Materializers
  messageCreated: (payload) => tables.messages.insert(payload),

  messageDeleted: ({ id }) => tables.messages.delete().where({ id }),

  // Tool Call Materializers
  toolCallCreated: (payload) => tables.tool_calls.insert(payload),

  toolCallUpdated: ({ id, ...updates }) => tables.tool_calls.update(updates).where({ id }),

  toolCallDeleted: ({ id }) => tables.tool_calls.delete().where({ id }),

  // Approval Materializers
  approvalCreated: (payload) => tables.approvals.insert(payload),

  approvalUpdated: ({ id, ...updates }) => tables.approvals.update(updates).where({ id }),

  approvalDeleted: ({ id }) => tables.approvals.delete().where({ id }),

  // Worker Materializers
  workerRegistered: (payload) => tables.workers.insert(payload),

  workerUpdated: ({ id, ...updates }) => tables.workers.update(updates).where({ id }),

  workerDeleted: ({ id }) => tables.workers.delete().where({ id }),

  // Schedule Materializers
  scheduleCreated: (payload) => tables.schedules.insert(payload),

  scheduleUpdated: ({ id, ...updates }) => tables.schedules.update(updates).where({ id }),

  scheduleDeleted: ({ id }) => tables.schedules.delete().where({ id }),

  // Client Materializers
  clientRegistered: (payload) => tables.clients.insert(payload),

  clientDeleted: ({ id }) => tables.clients.delete().where({ id }),

  // Client Subscription Materializers
  clientSubscriptionCreated: (payload) => tables.client_subscriptions.insert(payload),

  clientSubscriptionDeleted: ({ client_id, thread_id }) =>
    tables.client_subscriptions.delete().where({ client_id, thread_id }),

  // Session Mapping Materializers
  sessionLinked: (payload) => tables.session_mappings.insert(payload),

  sessionUnlinked: ({ id }) => tables.session_mappings.delete().where({ id }),
})

// ============================================================================
// SCHEMA EXPORT
// ============================================================================

const state = State.SQLite.makeState({ tables, materializers })

export const schema = makeSchema({ events, state })

// Export events and tables for use in queries
export { events, tables }

// Export types for use in queries
export type HubSchema = typeof schema
export type HubEvents = typeof events
export type HubTables = typeof tables
