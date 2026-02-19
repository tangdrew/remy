/**
 * Drizzle ORM Schema for Remy
 *
 * Shared database schema — single source of truth for all packages.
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
		// Focus Mode: Link thread to a task
		task_id: text("task_id"),
		// Waiting state for human-in-the-loop
		waiting_reason: text("waiting_reason"),
		waiting_since: timestamp("waiting_since", { mode: "string" }),
		waiting_type: text("waiting_type"),
		// AI Task Assignment: Plan generation and approval
		plan: jsonb("plan"),
		plan_approved_at: timestamp("plan_approved_at", { mode: "string" }),
		assigned_at: timestamp("assigned_at", { mode: "string" }),
		assigned_by: text("assigned_by"),
		// Claude Code SDK session ID for conversation continuity
		claude_session_id: text("claude_session_id"),
		// Conversation branching: track forked threads
		forked_from_thread_id: text("forked_from_thread_id"),
		forked_at_message_id: text("forked_at_message_id"),
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
		updated_at: timestamp("updated_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		statusIdx: index("idx_threads_status").on(table.status),
		taskIdIdx: index("idx_threads_task_id").on(table.task_id),
	}),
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
		threadIdx: index("idx_messages_thread").on(
			table.thread_id,
			table.created_at,
		),
		statusIdx: index("idx_messages_status").on(table.status),
	}),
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
		messageIdx: index("idx_parts_message").on(
			table.message_id,
			table.part_index,
		),
		typeStatusIdx: index("idx_parts_type_status").on(table.type, table.status),
		toolCallIdIdx: index("idx_parts_tool_call_id").on(table.tool_call_id),
		uniqueIdx: unique().on(table.message_id, table.part_index),
	}),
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
	created_at: timestamp("created_at", { mode: "string" })
		.notNull()
		.defaultNow(),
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
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
		type: text("type").default("recurring").notNull(),
		run_at: timestamp("run_at", { mode: "string" }),
		timezone: text("timezone").default("America/New_York").notNull(),
		execution: text("execution").default("agent").notNull(),
		function: text("function"),
		function_config: jsonb("function_config"),
		retry_enabled: boolean("retry_enabled").default(false).notNull(),
		max_retries: integer("max_retries").default(3).notNull(),
		retry_delay_ms: integer("retry_delay_ms").default(60000).notNull(),
		retry_backoff_multiplier: real("retry_backoff_multiplier")
			.default(2.0)
			.notNull(),
		locked_by: text("locked_by"),
		locked_at: timestamp("locked_at", { mode: "string" }),
	},
	(table) => ({
		lockIdx: index("idx_schedules_lock").on(
			table.enabled,
			table.next_run_at,
			table.locked_by,
		),
	}),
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
		scheduleIdIdx: index("idx_schedule_runs_schedule_id").on(
			table.schedule_id,
			table.started_at,
		),
		statusIdx: index("idx_schedule_runs_status").on(
			table.status,
			table.started_at,
		),
	}),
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
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
		updated_at: timestamp("updated_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		statusIdx: index("idx_tasks_status").on(table.status),
		obsidianFileIdx: index("idx_tasks_obsidian_file").on(
			table.obsidian_file,
			table.obsidian_line,
		),
	}),
);

export const approvals = pgTable(
	"approvals",
	{
		id: text("id").primaryKey(),
		thread_id: text("thread_id")
			.notNull()
			.references(() => threads.id, { onDelete: "cascade" }),
		part_id: text("part_id").notNull(),
		tool: text("tool").notNull(),
		arguments: jsonb("arguments").notNull(),
		summary: text("summary"),
		status: text("status").default("pending").notNull(),
		decided_by: text("decided_by"),
		decided_at: timestamp("decided_at", { mode: "string" }),
		expires_at: timestamp("expires_at", { mode: "string" }),
		requested_paths: jsonb("requested_paths"),
		remember_scope: text("remember_scope"),
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		statusIdx: index("idx_approvals_status").on(table.status),
	}),
);

export const settings = pgTable("settings", {
	key: text("key").primaryKey(),
	value: jsonb("value").notNull(),
	updated_at: timestamp("updated_at", { mode: "string" })
		.notNull()
		.defaultNow(),
});

export const goals = pgTable(
	"goals",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		description: text("description"),
		identity_statement: text("identity_statement"),
		category: text("category"),

		// Outcome tracking (optional)
		outcome_metric: text("outcome_metric"),
		outcome_target: real("outcome_target"),
		outcome_unit: text("outcome_unit"),

		// Timeline
		target_date: timestamp("target_date", { mode: "string" }),

		// Organization
		color: text("color"),
		icon: text("icon"),
		sort_order: text("sort_order"),
		archived: boolean("archived").default(false).notNull(),

		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
		updated_at: timestamp("updated_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		archivedIdx: index("idx_goals_archived").on(table.archived),
	}),
);

export const goalCheckIns = pgTable(
	"goal_check_ins",
	{
		id: text("id").primaryKey(),
		goal_id: text("goal_id")
			.notNull()
			.references(() => goals.id, { onDelete: "cascade" }),
		date: text("date").notNull(),
		value: real("value").notNull(),
		notes: text("notes"),
		source: text("source"),
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		goalDateIdx: index("idx_goal_check_ins_goal_date").on(
			table.goal_id,
			table.date,
		),
		uniqueGoalDate: unique("uq_goal_check_ins_goal_date").on(
			table.goal_id,
			table.date,
		),
	}),
);

export const habits = pgTable(
	"habits",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		description: text("description"),
		frequency_type: text("frequency_type").notNull(),
		frequency_count: real("frequency_count"),
		frequency_period: text("frequency_period"),
		tracking_type: text("tracking_type").notNull().default("boolean"),
		target_value: real("target_value"),
		unit: text("unit"),
		color: text("color"),
		icon: text("icon"),
		enabled: boolean("enabled").default(true).notNull(),
		sort_order: text("sort_order"),
		goal_id: text("goal_id").references(() => goals.id, {
			onDelete: "set null",
		}),
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
		updated_at: timestamp("updated_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		enabledIdx: index("idx_habits_enabled").on(table.enabled),
	}),
);

export const habitEntries = pgTable(
	"habit_entries",
	{
		id: text("id").primaryKey(),
		habit_id: text("habit_id")
			.notNull()
			.references(() => habits.id, { onDelete: "cascade" }),
		date: text("date").notNull(),
		completed: boolean("completed").default(false).notNull(),
		value: real("value"),
		notes: text("notes"),
		status: text("status"),
		created_at: timestamp("created_at", { mode: "string" })
			.notNull()
			.defaultNow(),
	},
	(table) => ({
		habitDateIdx: index("idx_habit_entries_habit_date").on(
			table.habit_id,
			table.date,
		),
		dateIdx: index("idx_habit_entries_date").on(table.date),
		uniqueHabitDate: unique("uq_habit_entries_habit_date").on(
			table.habit_id,
			table.date,
		),
	}),
);

export const toolRegistry = pgTable("tool_registry", {
	name: text("name").primaryKey(),
	label: text("label"),
	description: text("description"),
	parameters_json: jsonb("parameters_json"),
	source: text("source").notNull(), // "worker" | "extension" | "core"
	annotations: jsonb("annotations"),
	enabled_default: boolean("enabled_default").default(true).notNull(),
	updated_at: timestamp("updated_at", { mode: "string" })
		.notNull()
		.defaultNow(),
});

export const extensions = pgTable("extensions", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	description: text("description"),
	code: text("code").notNull(),
	enabled: boolean("enabled").default(true).notNull(),
	created_by: text("created_by").notNull(), // "user" | "agent"
	created_at: timestamp("created_at", { mode: "string" })
		.notNull()
		.defaultNow(),
	updated_at: timestamp("updated_at", { mode: "string" }),
	version: integer("version").default(1).notNull(),
});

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

export type Approval = typeof approvals.$inferSelect;
export type NewApproval = typeof approvals.$inferInsert;

export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;

export type Goal = typeof goals.$inferSelect;
export type NewGoal = typeof goals.$inferInsert;

export type GoalCheckIn = typeof goalCheckIns.$inferSelect;
export type NewGoalCheckIn = typeof goalCheckIns.$inferInsert;

export type Habit = typeof habits.$inferSelect;
export type NewHabit = typeof habits.$inferInsert;

export type HabitEntry = typeof habitEntries.$inferSelect;
export type NewHabitEntry = typeof habitEntries.$inferInsert;

export type ToolRegistryEntry = typeof toolRegistry.$inferSelect;
export type NewToolRegistryEntry = typeof toolRegistry.$inferInsert;

export type Extension = typeof extensions.$inferSelect;
export type NewExtension = typeof extensions.$inferInsert;

// Alias for MessagePart row type
export type MessagePartRow = MessagePart;
