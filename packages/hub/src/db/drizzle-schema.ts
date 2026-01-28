/**
 * Drizzle ORM Schema for Remy Hub
 *
 * Database schema using Drizzle ORM with Postgres.
 * Used with Zero Sync for real-time client synchronization.
 */

import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core'

// ============================================================================
// BUSINESS TABLES
// ============================================================================

export const threads = pgTable(
  'threads',
  {
    id: text('id').primaryKey(),
    title: text('title'),
    status: text('status').default('active').notNull(),
    source_type: text('source_type').notNull(),
    source_id: text('source_id'),
    is_title_generated: boolean('is_title_generated').default(false),
    tool_config: jsonb('tool_config'), // JSON - thread-level tool configuration
    // Focus Mode: Link thread to a task
    task_id: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    // Waiting state fields for human-in-the-loop patterns
    waiting_reason: text('waiting_reason'),
    waiting_since: timestamp('waiting_since', { mode: 'string' }),
    waiting_type: text('waiting_type'), // 'question' | 'approval' | 'manual'
    // AI Task Assignment fields (planning state support)
    plan: jsonb('plan'), // ThreadPlan: { steps: [], confidence: 'high'|'medium'|'low', questions: [] }
    plan_approved_at: timestamp('plan_approved_at', { mode: 'string' }),
    assigned_at: timestamp('assigned_at', { mode: 'string' }),
    assigned_by: text('assigned_by'), // 'user' | 'bulk' | 'schedule' | 'label'
    // Claude Code SDK session ID for conversation continuity
    claude_session_id: text('claude_session_id'),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_threads_status').on(table.status),
    taskIdIdx: index('idx_threads_task_id').on(table.task_id),
  })
)

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    thread_id: text('thread_id')
      .notNull()
      .references(() => threads.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    status: text('status').notNull().default('completed'),
    error: text('error'),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    threadIdx: index('idx_messages_thread').on(table.thread_id, table.created_at),
    statusIdx: index('idx_messages_status').on(table.status),
  })
)

export const messageParts = pgTable(
  'message_parts',
  {
    id: text('id').primaryKey(),
    message_id: text('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    part_index: integer('part_index').notNull(),

    type: text('type').notNull(),
    status: text('status').notNull().default('completed'),

    content: text('content'),

    tool_call_id: text('tool_call_id'),
    tool_name: text('tool_name'),
    tool_arguments: jsonb('tool_arguments'),

    tool_result: jsonb('tool_result'),
    tool_error: jsonb('tool_error'),

    worker_id: text('worker_id'),
    started_at: timestamp('started_at', { mode: 'string' }),
    completed_at: timestamp('completed_at', { mode: 'string' }),

    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    messageIdx: index('idx_parts_message').on(table.message_id, table.part_index),
    typeStatusIdx: index('idx_parts_type_status').on(table.type, table.status),
    toolCallIdIdx: index('idx_parts_tool_call_id').on(table.tool_call_id),
    uniqueIdx: unique().on(table.message_id, table.part_index),
  })
)

export const toolCalls = pgTable(
  'tool_calls',
  {
    id: text('id').primaryKey(),
    thread_id: text('thread_id')
      .notNull()
      .references(() => threads.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    arguments: jsonb('arguments').notNull(),
    worker_id: text('worker_id'),
    status: text('status').default('pending').notNull(),
    result: jsonb('result'),
    error: jsonb('error'),
    started_at: timestamp('started_at', { mode: 'string' }),
    completed_at: timestamp('completed_at', { mode: 'string' }),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_tool_calls_status').on(table.status),
    threadIdx: index('idx_tool_calls_thread').on(table.thread_id),
  })
)

export const approvals = pgTable(
  'approvals',
  {
    id: text('id').primaryKey(),
    thread_id: text('thread_id')
      .notNull()
      .references(() => threads.id, { onDelete: 'cascade' }),
    part_id: text('part_id').notNull(),
    tool: text('tool').notNull(),
    arguments: jsonb('arguments').notNull(),
    summary: text('summary'),
    status: text('status').default('pending').notNull(),
    decided_by: text('decided_by'),
    decided_at: timestamp('decided_at', { mode: 'string' }),
    expires_at: timestamp('expires_at', { mode: 'string' }),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_approvals_status').on(table.status),
  })
)

export const workers = pgTable('workers', {
  id: text('id').primaryKey(),
  name: text('name'),
  secret_hash: text('secret_hash').notNull(),
  platform: jsonb('platform'),
  capabilities: jsonb('capabilities'),
  tools: jsonb('tools'),
  status: text('status').default('offline').notNull(),
  last_heartbeat: timestamp('last_heartbeat', { mode: 'string' }),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

export const schedules = pgTable(
  'schedules',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    cron: text('cron').notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    prompt: text('prompt').notNull(),
    thread_title_template: text('thread_title_template'),
    allowed_tools: jsonb('allowed_tools'),
    next_run_at: timestamp('next_run_at', { mode: 'string' }),
    last_run_at: timestamp('last_run_at', { mode: 'string' }),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
    // Schedule type columns
    type: text('type').default('recurring').notNull(),
    run_at: timestamp('run_at', { mode: 'string' }), // For one-time schedules
    timezone: text('timezone').default('America/New_York').notNull(),
    // Execution type columns
    execution: text('execution').default('agent').notNull(), // 'agent' | 'function'
    function: text('function'), // Registry key, e.g., 'obsidian.syncTasks'
    function_config: jsonb('function_config'),
    // Retry configuration
    retry_enabled: boolean('retry_enabled').default(false).notNull(),
    max_retries: integer('max_retries').default(3).notNull(),
    retry_delay_ms: integer('retry_delay_ms').default(60000).notNull(),
    retry_backoff_multiplier: real('retry_backoff_multiplier').default(2.0).notNull(),
    // Locking for distributed coordination
    locked_by: text('locked_by'), // Instance ID that claimed this schedule
    locked_at: timestamp('locked_at', { mode: 'string' }),
  },
  (table) => ({
    lockIdx: index('idx_schedules_lock').on(table.enabled, table.next_run_at, table.locked_by),
  })
)

export const scheduleRuns = pgTable(
  'schedule_runs',
  {
    id: text('id').primaryKey(),
    schedule_id: text('schedule_id')
      .notNull()
      .references(() => schedules.id, { onDelete: 'cascade' }),
    execution: text('execution').default('agent').notNull(), // 'agent' | 'function'
    thread_id: text('thread_id'), // Only for agent runs
    result: jsonb('result'), // Function result, null for agent runs
    started_at: timestamp('started_at', { mode: 'string' }).notNull(),
    completed_at: timestamp('completed_at', { mode: 'string' }),
    duration_ms: integer('duration_ms'),
    status: text('status').notNull(), // 'running' | 'completed' | 'failed' | 'timed_out'
    error_type: text('error_type'),
    error_message: text('error_message'),
    error_stack: text('error_stack'),
    attempt_number: integer('attempt_number').default(1).notNull(),
    retry_of_run_id: text('retry_of_run_id'),
    triggered_by: text('triggered_by').default('cron').notNull(), // 'cron' | 'manual' | 'retry'
    scheduled_time: timestamp('scheduled_time', { mode: 'string' }).notNull(),
  },
  (table) => ({
    scheduleIdIdx: index('idx_schedule_runs_schedule_id').on(table.schedule_id, table.started_at),
    statusIdx: index('idx_schedule_runs_status').on(table.status, table.started_at),
  })
)

export const clients = pgTable('clients', {
  id: text('id').primaryKey(),
  name: text('name'),
  secret_hash: text('secret_hash').notNull(),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

export const clientSubscriptions = pgTable('client_subscriptions', {
  client_id: text('client_id')
    .primaryKey()
    .references(() => clients.id, { onDelete: 'cascade' }),
  thread_id: text('thread_id')
    .notNull()
    .references(() => threads.id, { onDelete: 'cascade' }),
  subscribed_at: timestamp('subscribed_at', { mode: 'string' }).notNull().defaultNow(),
})

export const sessionMappings = pgTable('session_mappings', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id')
    .notNull()
    .references(() => threads.id, { onDelete: 'cascade' }),
  opencode_session_id: text('opencode_session_id').notNull(),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
})

export const tasks = pgTable(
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
    due_at: timestamp('due_at', { mode: 'string' }),
    scheduled_at: timestamp('scheduled_at', { mode: 'string' }),
    // Organization
    project: text('project'),
    tags: jsonb('tags'),
    // Obsidian linkage
    obsidian_file: text('obsidian_file'),
    obsidian_line: integer('obsidian_line'),
    obsidian_checksum: text('obsidian_checksum'),
    obsidian_synced_at: timestamp('obsidian_synced_at', { mode: 'string' }),
    // Agent integration
    thread_id: text('thread_id').references(() => threads.id, { onDelete: 'set null' }),
    agent_actionable: integer('agent_actionable').default(0),
    // Manual ordering (fractional indexing)
    sort_order: text('sort_order'),
    // Timestamps
    completed_at: timestamp('completed_at', { mode: 'string' }),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_tasks_status').on(table.status),
    dueIdx: index('idx_tasks_due').on(table.due_at),
    scheduledAtIdx: index('idx_tasks_scheduled_at').on(table.scheduled_at),
    sourceIdx: index('idx_tasks_source').on(table.source, table.source_id),
    sortOrderIdx: index('idx_tasks_sort_order').on(table.sort_order),
  })
)

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
})

export const habits = pgTable(
  'habits',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    frequency_type: text('frequency_type').notNull(), // 'daily' | 'times_per_period'
    frequency_count: real('frequency_count'), // null for daily, number for times_per_period
    frequency_period: text('frequency_period'), // 'day' | 'week' | 'month' | 'quarter'
    tracking_type: text('tracking_type').notNull().default('boolean'),
    target_value: real('target_value'), // Float for numeric targets (e.g., 10000.0 steps)
    unit: text('unit'),
    color: text('color'),
    icon: text('icon'),
    enabled: boolean('enabled').default(true).notNull(),
    sort_order: text('sort_order'),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    enabledIdx: index('idx_habits_enabled').on(table.enabled),
  })
)

export const habitEntries = pgTable(
  'habit_entries',
  {
    id: text('id').primaryKey(),
    habit_id: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD - user-selectable for backfill/editing
    completed: boolean('completed').default(false).notNull(),
    value: real('value'), // Float for numeric habit values (e.g., 12847.5 steps)
    notes: text('notes'),
    created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  },
  (table) => ({
    habitDateIdx: index('idx_habit_entries_habit_date').on(table.habit_id, table.date),
    dateIdx: index('idx_habit_entries_date').on(table.date),
    // Unique constraint: one entry per habit per date
    uniqueHabitDate: unique('uq_habit_entries_habit_date').on(table.habit_id, table.date),
  })
)

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type Thread = typeof threads.$inferSelect
export type NewThread = typeof threads.$inferInsert

export type Message = typeof messages.$inferSelect
export type NewMessage = typeof messages.$inferInsert

export type MessagePart = typeof messageParts.$inferSelect
export type NewMessagePart = typeof messageParts.$inferInsert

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

export type DbHabit = typeof habits.$inferSelect
export type NewDbHabit = typeof habits.$inferInsert

export type DbHabitEntry = typeof habitEntries.$inferSelect
export type NewDbHabitEntry = typeof habitEntries.$inferInsert
