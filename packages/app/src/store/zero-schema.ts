/**
 * Zero Schema for App
 *
 * This file is a copy of the auto-generated schema from packages/hub.
 * To regenerate, run: cd packages/hub && bunx drizzle-zero generate
 * Then copy the content here.
 */

import type { ReadonlyJSONValue, Row } from "@rocicorp/zero";
import { createBuilder } from "@rocicorp/zero";

const approvalsTable = {
	name: "approvals",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		part_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		tool: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		arguments: {
			type: "json",
			optional: false,
			customType: null as unknown as ReadonlyJSONValue,
		},
		summary: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		decided_by: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		decided_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		expires_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const clientSubscriptionsTable = {
	name: "clientSubscriptions",
	columns: {
		client_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		subscribed_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["client_id"],
	serverName: "client_subscriptions",
} as const;

const clientsTable = {
	name: "clients",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		name: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		secret_hash: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const habitEntriesTable = {
	name: "habitEntries",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		habit_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		date: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		completed: {
			type: "boolean",
			optional: true,
			customType: null as unknown as boolean,
		},
		value: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		notes: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
	serverName: "habit_entries",
} as const;

const habitsTable = {
	name: "habits",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		name: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		description: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		frequency_type: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		frequency_count: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		frequency_period: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		tracking_type: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		target_value: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		unit: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		color: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		icon: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		enabled: {
			type: "boolean",
			optional: true,
			customType: null as unknown as boolean,
		},
		sort_order: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		updated_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const messagePartsTable = {
	name: "messageParts",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		message_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		part_index: {
			type: "number",
			optional: false,
			customType: null as unknown as number,
		},
		type: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		content: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		tool_call_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		tool_name: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		tool_arguments: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		tool_result: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		tool_error: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		worker_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		started_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		completed_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
	serverName: "message_parts",
} as const;

const messagesTable = {
	name: "messages",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		role: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		content: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		error: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const scheduleRunsTable = {
	name: "scheduleRuns",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		schedule_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		execution: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		result: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		started_at: {
			type: "number",
			optional: false,
			customType: null as unknown as number,
		},
		completed_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		duration_ms: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		status: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		error_type: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		error_message: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		error_stack: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		attempt_number: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		retry_of_run_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		triggered_by: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		scheduled_time: {
			type: "number",
			optional: false,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
	serverName: "schedule_runs",
} as const;

const schedulesTable = {
	name: "schedules",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		name: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		cron: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		enabled: {
			type: "boolean",
			optional: true,
			customType: null as unknown as boolean,
		},
		prompt: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_title_template: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		allowed_tools: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		next_run_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		last_run_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		type: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		run_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		timezone: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		execution: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		function: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		function_config: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		retry_enabled: {
			type: "boolean",
			optional: true,
			customType: null as unknown as boolean,
		},
		max_retries: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		retry_delay_ms: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		retry_backoff_multiplier: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		locked_by: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		locked_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const sessionMappingsTable = {
	name: "sessionMappings",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		opencode_session_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		updated_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
	serverName: "session_mappings",
} as const;

const settingsTable = {
	name: "settings",
	columns: {
		key: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		value: {
			type: "json",
			optional: false,
			customType: null as unknown as ReadonlyJSONValue,
		},
		updated_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["key"],
} as const;

const tasksTable = {
	name: "tasks",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		source: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		source_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		title: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		description: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		priority: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		due_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		scheduled_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		project: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		tags: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		obsidian_file: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		obsidian_line: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		obsidian_checksum: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		obsidian_synced_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		thread_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		agent_actionable: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		sort_order: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		completed_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		updated_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const threadsTable = {
	name: "threads",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		title: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		source_type: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		source_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		is_title_generated: {
			type: "boolean",
			optional: true,
			customType: null as unknown as boolean,
		},
		tool_config: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		updated_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

const toolCallsTable = {
	name: "toolCalls",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		thread_id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		tool: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		arguments: {
			type: "json",
			optional: false,
			customType: null as unknown as ReadonlyJSONValue,
		},
		worker_id: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		result: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		error: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		started_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		completed_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
	serverName: "tool_calls",
} as const;

const workersTable = {
	name: "workers",
	columns: {
		id: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		name: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		secret_hash: {
			type: "string",
			optional: false,
			customType: null as unknown as string,
		},
		platform: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		capabilities: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		tools: {
			type: "json",
			optional: true,
			customType: null as unknown as ReadonlyJSONValue,
		},
		status: {
			type: "string",
			optional: true,
			customType: null as unknown as string,
		},
		last_heartbeat: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
		created_at: {
			type: "number",
			optional: true,
			customType: null as unknown as number,
		},
	},
	primaryKey: ["id"],
} as const;

/**
 * The Zero schema object.
 */
export const schema = {
	tables: {
		approvals: approvalsTable,
		clientSubscriptions: clientSubscriptionsTable,
		clients: clientsTable,
		habitEntries: habitEntriesTable,
		habits: habitsTable,
		messageParts: messagePartsTable,
		messages: messagesTable,
		scheduleRuns: scheduleRunsTable,
		schedules: schedulesTable,
		sessionMappings: sessionMappingsTable,
		settings: settingsTable,
		tasks: tasksTable,
		threads: threadsTable,
		toolCalls: toolCallsTable,
		workers: workersTable,
	},
	relationships: {},
	enableLegacyQueries: false,
	enableLegacyMutators: false,
} as const;

export type Schema = typeof schema;

// Row types
export type Approval = Row["approvals"];
export type ClientSubscription = Row["clientSubscriptions"];
export type Client = Row["clients"];
export type HabitEntry = Row["habitEntries"];
export type Habit = Row["habits"];
export type MessagePart = Row["messageParts"];
export type Message = Row["messages"];
export type ScheduleRun = Row["scheduleRuns"];
export type Schedule = Row["schedules"];
export type SessionMapping = Row["sessionMappings"];
export type Setting = Row["settings"];
export type Task = Row["tasks"];
export type Thread = Row["threads"];
export type ToolCall = Row["toolCalls"];
export type Worker = Row["workers"];

// ZQL query builder
export const zql = createBuilder(schema);

// Register schema with Zero's default types
declare module "@rocicorp/zero" {
	interface DefaultTypes {
		schema: Schema;
	}
}
