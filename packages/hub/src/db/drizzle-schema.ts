/**
 * Drizzle ORM Schema for Remy Hub
 *
 * Database schema using Drizzle ORM with SQLite.
 * Includes all business tables plus the outbox table for reliable event publication.
 */

import { sql } from 'drizzle-orm'
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

// ============================================================================
// BUSINESS TABLES
// ============================================================================

export const threads = sqliteTable('threads', {
  id: text('id').primaryKey(),
  title: text('title'),
  status: text('status').default('active').notNull(),
  source_type: text('source_type').notNull(),
  source_id: text('source_id'),
  is_title_generated: integer('is_title_generated', { mode: 'boolean' }).default(false),
  tool_config: text('tool_config'), // JSON - thread-level tool configuration
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
})

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  created_at: text('created_at').notNull(),
})

export const toolCalls = sqliteTable('tool_calls', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  tool: text('tool').notNull(),
  arguments: text('arguments').notNull(), // JSON
  worker_id: text('worker_id'),
  status: text('status').default('pending').notNull(),
  result: text('result'), // JSON
  error: text('error'), // JSON
  started_at: text('started_at'),
  completed_at: text('completed_at'),
  created_at: text('created_at').notNull(),
})

export const approvals = sqliteTable('approvals', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  call_id: text('call_id').notNull(),
  tool: text('tool').notNull(),
  arguments: text('arguments').notNull(), // JSON
  summary: text('summary'),
  status: text('status').default('pending').notNull(),
  decided_by: text('decided_by'),
  decided_at: text('decided_at'),
  expires_at: text('expires_at'),
  created_at: text('created_at').notNull(),
})

export const workers = sqliteTable('workers', {
  id: text('id').primaryKey(),
  name: text('name'),
  secret_hash: text('secret_hash').notNull(),
  platform: text('platform'), // JSON
  capabilities: text('capabilities'), // JSON array
  tools: text('tools'), // JSON
  status: text('status').default('offline').notNull(),
  last_heartbeat: text('last_heartbeat'),
  created_at: text('created_at').notNull(),
})

export const schedules = sqliteTable(
  'schedules',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    cron: text('cron').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).default(true).notNull(),
    prompt: text('prompt').notNull(),
    thread_title_template: text('thread_title_template'),
    allowed_tools: text('allowed_tools'), // JSON array
    next_run_at: text('next_run_at'),
    last_run_at: text('last_run_at'),
    created_at: text('created_at').notNull(),
    // Schedule type columns
    type: text('type').default('recurring').notNull(),
    run_at: text('run_at'), // For one-time schedules
    timezone: text('timezone').default('America/New_York').notNull(),
    // Execution type columns
    execution: text('execution').default('agent').notNull(), // 'agent' | 'function'
    function: text('function'), // Registry key, e.g., 'obsidian.syncTasks'
    function_config: text('function_config'), // JSON object
    // Retry configuration
    retry_enabled: integer('retry_enabled', { mode: 'boolean' }).default(false).notNull(),
    max_retries: integer('max_retries').default(3).notNull(),
    retry_delay_ms: integer('retry_delay_ms').default(60000).notNull(),
    retry_backoff_multiplier: real('retry_backoff_multiplier').default(2.0).notNull(),
    // Locking for distributed coordination
    locked_by: text('locked_by'), // Instance ID that claimed this schedule
    locked_at: text('locked_at'), // ISO timestamp when lock was acquired
  },
  (table) => ({
    lockIdx: index('idx_schedules_lock').on(table.enabled, table.next_run_at, table.locked_by),
  })
)

export const scheduleRuns = sqliteTable(
  'schedule_runs',
  {
    id: text('id').primaryKey(),
    schedule_id: text('schedule_id').notNull(),
    execution: text('execution').default('agent').notNull(), // 'agent' | 'function'
    thread_id: text('thread_id'), // Only for agent runs
    result: text('result'), // JSON-stringified function result, null for agent runs
    started_at: text('started_at').notNull(),
    completed_at: text('completed_at'),
    duration_ms: integer('duration_ms'),
    status: text('status').notNull(), // 'running' | 'completed' | 'failed' | 'timed_out'
    error_type: text('error_type'),
    error_message: text('error_message'),
    error_stack: text('error_stack'),
    attempt_number: integer('attempt_number').default(1).notNull(),
    retry_of_run_id: text('retry_of_run_id'),
    triggered_by: text('triggered_by').default('cron').notNull(), // 'cron' | 'manual' | 'retry'
    scheduled_time: text('scheduled_time').notNull(),
  },
  (table) => ({
    scheduleIdIdx: index('idx_schedule_runs_schedule_id').on(table.schedule_id, table.started_at),
    statusIdx: index('idx_schedule_runs_status').on(table.status, table.started_at),
  })
)

export const clients = sqliteTable('clients', {
  id: text('id').primaryKey(),
  name: text('name'),
  secret_hash: text('secret_hash').notNull(),
  created_at: text('created_at').notNull(),
})

export const clientSubscriptions = sqliteTable('client_subscriptions', {
  client_id: text('client_id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  subscribed_at: text('subscribed_at').notNull(),
})

export const sessionMappings = sqliteTable('session_mappings', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  opencode_session_id: text('opencode_session_id').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
})

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    // Source tracking
    source: text('source').notNull(),
    source_id: text('source_id'),
    // Core fields
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').default('inbox').notNull(),
    // Prioritization (Eisenhower-compatible)
    priority: integer('priority').default(0),
    due_at: text('due_at'),
    scheduled_at: text('scheduled_at'),
    // Organization
    project: text('project'),
    tags: text('tags'), // JSON array
    // Obsidian linkage
    obsidian_file: text('obsidian_file'),
    obsidian_line: integer('obsidian_line'),
    obsidian_checksum: text('obsidian_checksum'),
    obsidian_synced_at: text('obsidian_synced_at'),
    // Agent integration
    thread_id: text('thread_id'),
    agent_actionable: integer('agent_actionable').default(0),
    // Manual ordering (fractional indexing)
    sort_order: text('sort_order'),
    // Timestamps
    completed_at: text('completed_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    statusIdx: index('idx_tasks_status').on(table.status),
    dueIdx: index('idx_tasks_due').on(table.due_at),
    sourceIdx: index('idx_tasks_source').on(table.source, table.source_id),
    sortOrderIdx: index('idx_tasks_sort_order').on(table.sort_order),
  })
)

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(), // JSON
  updated_at: text('updated_at').notNull(),
})

// ============================================================================
// OUTBOX TABLE (for reliable event publication)
// ============================================================================

/**
 * Outbox table for reliable event publication to Durable Streams.
 *
 * This table implements the transactional outbox pattern:
 * 1. Business logic writes to business tables + outbox in same transaction
 * 2. Publisher reads unpublished rows and publishes to stream
 * 3. Published rows are marked with published_at timestamp
 *
 * Index on (stream_name, id) enables efficient queries for unpublished events.
 */
export const outbox = sqliteTable(
  'outbox',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stream_name: text('stream_name').notNull(),
    event_json: text('event_json').notNull(),
    txid: text('txid'),

    // Epoch tracking for compaction
    epoch: integer('epoch').notNull().default(1),

    // Schema version for forward compatibility
    schema_version: integer('schema_version').notNull().default(1),

    created_at: text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
    published_at: text('published_at'),

    // Track when this row was involved in compaction
    compacted_at: text('compacted_at'),
  },
  (table) => ({
    // Index for efficient queries: "get unpublished events for stream X"
    unpublishedIdx: index('idx_outbox_unpublished').on(table.stream_name, table.id),

    // Index for epoch-based queries
    epochIdx: index('idx_outbox_epoch').on(table.stream_name, table.epoch, table.id),
  })
)

/**
 * Stream manifest table for epoch-based compaction.
 *
 * Tracks metadata for each stream including current epoch, offset boundaries,
 * snapshot tracking, retention policies, and compaction statistics.
 */
export const streamManifest = sqliteTable(
  'stream_manifest',
  {
    stream_name: text('stream_name').primaryKey(),

    // Epoch tracking
    current_epoch: integer('current_epoch').notNull().default(1),

    // Offset boundaries
    earliest_offset: text('earliest_offset').notNull().default('-1'),
    latest_offset: text('latest_offset'),

    // Snapshot tracking
    latest_snapshot_offset: text('latest_snapshot_offset'),
    latest_snapshot_epoch: integer('latest_snapshot_epoch'),
    latest_snapshot_event_count: integer('latest_snapshot_event_count'),

    // Retention policy (JSON)
    retention_policy: text('retention_policy'),

    // Compaction history
    last_compacted_at: text('last_compacted_at'),
    compaction_count: integer('compaction_count').notNull().default(0),

    // Stats
    total_events_published: integer('total_events_published').notNull().default(0),
    total_events_compacted: integer('total_events_compacted').notNull().default(0),

    // Timestamps
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    // Index for finding streams needing compaction
    compactionIdx: index('idx_manifest_compaction').on(
      table.last_compacted_at,
      table.current_epoch
    ),
  })
)

/**
 * Compaction history table for audit logging.
 *
 * Records all compaction operations including metrics, status, and errors.
 */
export const compactionHistory = sqliteTable(
  'compaction_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stream_name: text('stream_name').notNull(),

    // Epoch transition
    from_epoch: integer('from_epoch').notNull(),
    to_epoch: integer('to_epoch').notNull(),

    // Offset range compacted
    from_offset: text('from_offset').notNull(),
    to_offset: text('to_offset').notNull(),

    // Snapshot info
    snapshot_offset: text('snapshot_offset'),
    snapshot_event_count: integer('snapshot_event_count'),

    // Metrics
    events_removed: integer('events_removed').notNull(),
    events_retained: integer('events_retained').notNull(),
    duration_ms: integer('duration_ms'),

    // Status
    status: text('status').notNull(), // 'success' | 'failed' | 'rolled_back'
    error_message: text('error_message'),

    // Timestamps
    started_at: text('started_at').notNull(),
    completed_at: text('completed_at'),
  },
  (table) => ({
    streamNameIdx: index('idx_compaction_history_stream').on(table.stream_name, table.started_at),
  })
)

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type Thread = typeof threads.$inferSelect
export type NewThread = typeof threads.$inferInsert

export type Message = typeof messages.$inferSelect
export type NewMessage = typeof messages.$inferInsert

export type ToolCall = typeof toolCalls.$inferSelect
export type NewToolCall = typeof toolCalls.$inferInsert

export type Approval = typeof approvals.$inferSelect
export type NewApproval = typeof approvals.$inferInsert

export type Worker = typeof workers.$inferSelect
export type NewWorker = typeof workers.$inferInsert

export type Schedule = typeof schedules.$inferSelect
export type NewSchedule = typeof schedules.$inferInsert

export type ScheduleRun = typeof scheduleRuns.$inferSelect
export type NewScheduleRun = typeof scheduleRuns.$inferInsert

export type Client = typeof clients.$inferSelect
export type NewClient = typeof clients.$inferInsert

export type ClientSubscription = typeof clientSubscriptions.$inferSelect
export type NewClientSubscription = typeof clientSubscriptions.$inferInsert

export type SessionMapping = typeof sessionMappings.$inferSelect
export type NewSessionMapping = typeof sessionMappings.$inferInsert

export type Task = typeof tasks.$inferSelect
export type NewTask = typeof tasks.$inferInsert

export type Setting = typeof settings.$inferSelect
export type NewSetting = typeof settings.$inferInsert

export type OutboxEvent = typeof outbox.$inferSelect
export type NewOutboxEvent = typeof outbox.$inferInsert

export type StreamManifest = typeof streamManifest.$inferSelect
export type NewStreamManifest = typeof streamManifest.$inferInsert

export type CompactionHistory = typeof compactionHistory.$inferSelect
export type NewCompactionHistory = typeof compactionHistory.$inferInsert
