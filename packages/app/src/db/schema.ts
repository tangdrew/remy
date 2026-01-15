/**
 * Drizzle ORM Schema for Remy App
 *
 * Database schema using Drizzle ORM with Postgres.
 * Copied from hub to avoid drizzle version conflicts.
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
} from "drizzle-orm/pg-core";

// ============================================================================
// BUSINESS TABLES
// ============================================================================

export const threads = pgTable(
  "threads",
  {
    id: text("id").primaryKey(),
    title: text("title"),
    status: text("status").default("active").notNull(),
    source_type: text("source_type").notNull(),
    source_id: text("source_id"),
    is_title_generated: boolean("is_title_generated").default(false),
    tool_config: jsonb("tool_config"),
    created_at: timestamp("created_at", { mode: "string" })
      .notNull()
      .defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    statusIdx: index("idx_threads_status").on(table.status),
  })
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    thread_id: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    status: text("status").notNull().default("completed"),
    error: text("error"),
    created_at: timestamp("created_at", { mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    threadIdx: index("idx_messages_thread").on(table.thread_id, table.created_at),
    statusIdx: index("idx_messages_status").on(table.status),
  })
);

export const messageParts = pgTable(
  "message_parts",
  {
    id: text("id").primaryKey(),
    message_id: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    part_index: integer("part_index").notNull(),
    type: text("type").notNull(),
    status: text("status").notNull().default("completed"),
    content: text("content"),
    tool_call_id: text("tool_call_id"),
    tool_name: text("tool_name"),
    tool_arguments: jsonb("tool_arguments"),
    tool_result: jsonb("tool_result"),
    tool_error: jsonb("tool_error"),
    worker_id: text("worker_id"),
    started_at: timestamp("started_at", { mode: "string" }),
    completed_at: timestamp("completed_at", { mode: "string" }),
    created_at: timestamp("created_at", { mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    messageIdx: index("idx_parts_message").on(table.message_id, table.part_index),
    typeStatusIdx: index("idx_parts_type_status").on(table.type, table.status),
    toolCallIdIdx: index("idx_parts_tool_call_id").on(table.tool_call_id),
    uniqueIdx: unique().on(table.message_id, table.part_index),
  })
);

export const workers = pgTable("workers", {
  id: text("id").primaryKey(),
  name: text("name"),
  secret_hash: text("secret_hash").notNull(),
  platform: jsonb("platform"),
  capabilities: jsonb("capabilities"),
  tools: jsonb("tools"),
  status: text("status").default("offline").notNull(),
  last_heartbeat: timestamp("last_heartbeat", { mode: "string" }),
  created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const schedules = pgTable(
  "schedules",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    cron: text("cron").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    prompt: text("prompt").notNull(),
    thread_title_template: text("thread_title_template"),
    allowed_tools: jsonb("allowed_tools"),
    next_run_at: timestamp("next_run_at", { mode: "string" }),
    last_run_at: timestamp("last_run_at", { mode: "string" }),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    type: text("type").default("recurring").notNull(),
    run_at: timestamp("run_at", { mode: "string" }),
    timezone: text("timezone").default("America/New_York").notNull(),
    execution: text("execution").default("agent").notNull(),
    function: text("function"),
    function_config: jsonb("function_config"),
    retry_enabled: boolean("retry_enabled").default(false).notNull(),
    max_retries: integer("max_retries").default(3).notNull(),
    retry_delay_ms: integer("retry_delay_ms").default(60000).notNull(),
    retry_backoff_multiplier: real("retry_backoff_multiplier").default(2.0).notNull(),
    locked_by: text("locked_by"),
    locked_at: timestamp("locked_at", { mode: "string" }),
  },
  (table) => ({
    lockIdx: index("idx_schedules_lock").on(table.enabled, table.next_run_at, table.locked_by),
  })
);

export const scheduleRuns = pgTable(
  "schedule_runs",
  {
    id: text("id").primaryKey(),
    schedule_id: text("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    execution: text("execution").default("agent").notNull(),
    thread_id: text("thread_id"),
    result: jsonb("result"),
    started_at: timestamp("started_at", { mode: "string" }).notNull(),
    completed_at: timestamp("completed_at", { mode: "string" }),
    duration_ms: integer("duration_ms"),
    status: text("status").notNull(),
    error_type: text("error_type"),
    error_message: text("error_message"),
    error_stack: text("error_stack"),
    attempt_number: integer("attempt_number").default(1).notNull(),
    retry_of_run_id: text("retry_of_run_id"),
    triggered_by: text("triggered_by").default("cron").notNull(),
    scheduled_time: timestamp("scheduled_time", { mode: "string" }).notNull(),
  },
  (table) => ({
    scheduleIdIdx: index("idx_schedule_runs_schedule_id").on(table.schedule_id, table.started_at),
    statusIdx: index("idx_schedule_runs_status").on(table.status, table.started_at),
  })
);

export const tasks = pgTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    source_id: text("source_id"),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").default("pending"),
    priority: integer("priority"),
    due_at: timestamp("due_at", { mode: "string" }),
    scheduled_at: timestamp("scheduled_at", { mode: "string" }),
    project: text("project"),
    tags: jsonb("tags"),
    obsidian_file: text("obsidian_file"),
    obsidian_line: integer("obsidian_line"),
    obsidian_checksum: text("obsidian_checksum"),
    obsidian_synced_at: timestamp("obsidian_synced_at", { mode: "string" }),
    thread_id: text("thread_id"),
    agent_actionable: integer("agent_actionable"),
    sort_order: text("sort_order"),
    completed_at: timestamp("completed_at", { mode: "string" }),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index("idx_tasks_status").on(table.status),
    obsidianFileIdx: index("idx_tasks_obsidian_file").on(table.obsidian_file, table.obsidian_line),
  })
);

// ============================================================================
// TYPE EXPORTS
// ============================================================================

export type Thread = typeof threads.$inferSelect;
export type NewThread = typeof threads.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;

export type MessagePart = typeof messageParts.$inferSelect;
export type NewMessagePart = typeof messageParts.$inferInsert;

export type Worker = typeof workers.$inferSelect;
export type NewWorker = typeof workers.$inferInsert;

export type Schedule = typeof schedules.$inferSelect;
export type NewSchedule = typeof schedules.$inferInsert;

export type ScheduleRun = typeof scheduleRuns.$inferSelect;
export type NewScheduleRun = typeof scheduleRuns.$inferInsert;

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;

// Alias for MessagePart row type
export type MessagePartRow = MessagePart;
