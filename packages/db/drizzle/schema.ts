import { pgTable, text, jsonb, timestamp, index, foreignKey, integer, boolean, real, unique } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const settings = pgTable("settings", {
	key: text().primaryKey().notNull(),
	value: jsonb().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
});

export const workers = pgTable("workers", {
	id: text().primaryKey().notNull(),
	name: text(),
	secretHash: text("secret_hash").notNull(),
	platform: jsonb(),
	capabilities: jsonb(),
	tools: jsonb(),
	status: text().default('offline').notNull(),
	lastHeartbeat: timestamp("last_heartbeat", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
});

export const clients = pgTable("clients", {
	id: text().primaryKey().notNull(),
	name: text(),
	secretHash: text("secret_hash").notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
});

export const scheduleRuns = pgTable("schedule_runs", {
	id: text().primaryKey().notNull(),
	scheduleId: text("schedule_id").notNull(),
	execution: text().default('agent').notNull(),
	threadId: text("thread_id"),
	result: jsonb(),
	startedAt: timestamp("started_at", { mode: 'string' }).notNull(),
	completedAt: timestamp("completed_at", { mode: 'string' }),
	durationMs: integer("duration_ms"),
	status: text().notNull(),
	errorType: text("error_type"),
	errorMessage: text("error_message"),
	errorStack: text("error_stack"),
	attemptNumber: integer("attempt_number").default(1).notNull(),
	retryOfRunId: text("retry_of_run_id"),
	triggeredBy: text("triggered_by").default('cron').notNull(),
	scheduledTime: timestamp("scheduled_time", { mode: 'string' }).notNull(),
}, (table) => [
	index("idx_schedule_runs_schedule_id").using("btree", table.scheduleId.asc().nullsLast().op("timestamp_ops"), table.startedAt.asc().nullsLast().op("timestamp_ops")),
	index("idx_schedule_runs_status").using("btree", table.status.asc().nullsLast().op("text_ops"), table.startedAt.asc().nullsLast().op("timestamp_ops")),
	foreignKey({
			columns: [table.scheduleId],
			foreignColumns: [schedules.id],
			name: "schedule_runs_schedule_id_schedules_id_fk"
		}).onDelete("cascade"),
]);

export const schedules = pgTable("schedules", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	cron: text().notNull(),
	enabled: boolean().default(true).notNull(),
	prompt: text().notNull(),
	threadTitleTemplate: text("thread_title_template"),
	allowedTools: jsonb("allowed_tools"),
	nextRunAt: timestamp("next_run_at", { mode: 'string' }),
	lastRunAt: timestamp("last_run_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	type: text().default('recurring').notNull(),
	runAt: timestamp("run_at", { mode: 'string' }),
	timezone: text().default('America/New_York').notNull(),
	execution: text().default('agent').notNull(),
	function: text(),
	functionConfig: jsonb("function_config"),
	retryEnabled: boolean("retry_enabled").default(false).notNull(),
	maxRetries: integer("max_retries").default(3).notNull(),
	retryDelayMs: integer("retry_delay_ms").default(60000).notNull(),
	retryBackoffMultiplier: real("retry_backoff_multiplier").default(2).notNull(),
	lockedBy: text("locked_by"),
	lockedAt: timestamp("locked_at", { mode: 'string' }),
}, (table) => [
	index("idx_schedules_lock").using("btree", table.enabled.asc().nullsLast().op("text_ops"), table.nextRunAt.asc().nullsLast().op("timestamp_ops"), table.lockedBy.asc().nullsLast().op("timestamp_ops")),
]);

export const tasks = pgTable("tasks", {
	id: text().primaryKey().notNull(),
	source: text().notNull(),
	sourceId: text("source_id"),
	title: text().notNull(),
	description: text(),
	status: text().default('inbox').notNull(),
	priority: integer().default(0),
	dueAt: timestamp("due_at", { mode: 'string' }),
	scheduledAt: timestamp("scheduled_at", { mode: 'string' }),
	project: text(),
	tags: jsonb(),
	obsidianFile: text("obsidian_file"),
	obsidianLine: integer("obsidian_line"),
	obsidianChecksum: text("obsidian_checksum"),
	obsidianSyncedAt: timestamp("obsidian_synced_at", { mode: 'string' }),
	threadId: text("thread_id"),
	agentActionable: integer("agent_actionable").default(0),
	sortOrder: text("sort_order"),
	completedAt: timestamp("completed_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_tasks_due").using("btree", table.dueAt.asc().nullsLast().op("timestamp_ops")),
	index("idx_tasks_sort_order").using("btree", table.sortOrder.asc().nullsLast().op("text_ops")),
	index("idx_tasks_source").using("btree", table.source.asc().nullsLast().op("text_ops"), table.sourceId.asc().nullsLast().op("text_ops")),
	index("idx_tasks_status").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "tasks_thread_id_threads_id_fk"
		}).onDelete("set null"),
]);

export const toolCalls = pgTable("tool_calls", {
	id: text().primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	tool: text().notNull(),
	arguments: jsonb().notNull(),
	workerId: text("worker_id"),
	status: text().default('pending').notNull(),
	result: jsonb(),
	error: jsonb(),
	startedAt: timestamp("started_at", { mode: 'string' }),
	completedAt: timestamp("completed_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_tool_calls_status").using("btree", table.status.asc().nullsLast().op("text_ops")),
	index("idx_tool_calls_thread").using("btree", table.threadId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "tool_calls_thread_id_threads_id_fk"
		}).onDelete("cascade"),
]);

export const messageParts = pgTable("message_parts", {
	id: text().primaryKey().notNull(),
	messageId: text("message_id").notNull(),
	partIndex: integer("part_index").notNull(),
	type: text().notNull(),
	status: text().default('completed').notNull(),
	content: text(),
	toolCallId: text("tool_call_id"),
	toolName: text("tool_name"),
	toolArguments: jsonb("tool_arguments"),
	toolResult: jsonb("tool_result"),
	toolError: jsonb("tool_error"),
	workerId: text("worker_id"),
	startedAt: timestamp("started_at", { mode: 'string' }),
	completedAt: timestamp("completed_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_parts_message").using("btree", table.messageId.asc().nullsLast().op("int4_ops"), table.partIndex.asc().nullsLast().op("text_ops")),
	index("idx_parts_tool_call_id").using("btree", table.toolCallId.asc().nullsLast().op("text_ops")),
	index("idx_parts_type_status").using("btree", table.type.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.messageId],
			foreignColumns: [messages.id],
			name: "message_parts_message_id_messages_id_fk"
		}).onDelete("cascade"),
	unique("message_parts_message_id_part_index_unique").on(table.messageId, table.partIndex),
]);

export const messages = pgTable("messages", {
	id: text().primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	role: text().notNull(),
	content: text().notNull(),
	status: text().default('completed').notNull(),
	error: text(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_messages_status").using("btree", table.status.asc().nullsLast().op("text_ops")),
	index("idx_messages_thread").using("btree", table.threadId.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "messages_thread_id_threads_id_fk"
		}).onDelete("cascade"),
]);

export const threads = pgTable("threads", {
	id: text().primaryKey().notNull(),
	title: text(),
	status: text().default('active').notNull(),
	sourceType: text("source_type").notNull(),
	sourceId: text("source_id"),
	isTitleGenerated: boolean("is_title_generated").default(false),
	toolConfig: jsonb("tool_config"),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_threads_status").using("btree", table.status.asc().nullsLast().op("text_ops")),
]);

export const approvals = pgTable("approvals", {
	id: text().primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	partId: text("part_id").notNull(),
	tool: text().notNull(),
	arguments: jsonb().notNull(),
	summary: text(),
	status: text().default('pending').notNull(),
	decidedBy: text("decided_by"),
	decidedAt: timestamp("decided_at", { mode: 'string' }),
	expiresAt: timestamp("expires_at", { mode: 'string' }),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_approvals_status").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "approvals_thread_id_threads_id_fk"
		}).onDelete("cascade"),
]);

export const clientSubscriptions = pgTable("client_subscriptions", {
	clientId: text("client_id").primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	subscribedAt: timestamp("subscribed_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.clientId],
			foreignColumns: [clients.id],
			name: "client_subscriptions_client_id_clients_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "client_subscriptions_thread_id_threads_id_fk"
		}).onDelete("cascade"),
]);

export const sessionMappings = pgTable("session_mappings", {
	id: text().primaryKey().notNull(),
	threadId: text("thread_id").notNull(),
	opencodeSessionId: text("opencode_session_id").notNull(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.threadId],
			foreignColumns: [threads.id],
			name: "session_mappings_thread_id_threads_id_fk"
		}).onDelete("cascade"),
]);

export const habits = pgTable("habits", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	description: text(),
	frequencyType: text("frequency_type").notNull(),
	frequencyCount: real("frequency_count"),
	frequencyPeriod: text("frequency_period"),
	trackingType: text("tracking_type").default('boolean').notNull(),
	targetValue: real("target_value"),
	unit: text(),
	color: text(),
	icon: text(),
	enabled: boolean().default(true).notNull(),
	sortOrder: text("sort_order"),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_habits_enabled").using("btree", table.enabled.asc().nullsLast().op("bool_ops")),
]);

export const habitEntries = pgTable("habit_entries", {
	id: text().primaryKey().notNull(),
	habitId: text("habit_id").notNull(),
	date: text().notNull(),
	completed: boolean().default(false).notNull(),
	value: real(),
	notes: text(),
	createdAt: timestamp("created_at", { mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_habit_entries_date").using("btree", table.date.asc().nullsLast().op("text_ops")),
	index("idx_habit_entries_habit_date").using("btree", table.habitId.asc().nullsLast().op("text_ops"), table.date.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.habitId],
			foreignColumns: [habits.id],
			name: "habit_entries_habit_id_habits_id_fk"
		}).onDelete("cascade"),
	unique("uq_habit_entries_habit_date").on(table.habitId, table.date),
]);
