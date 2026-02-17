/**
 * Zero Named Queries for App
 *
 * Defines all queries that can be executed against the Zero-synced data.
 * This is a local copy to make the app self-contained.
 *
 * @see https://zero.rocicorp.dev/docs/queries
 */

import { defineQueries, defineQuery } from "@rocicorp/zero";
import { z } from "zod";
import { zql } from "./zero-schema";

/**
 * Zero context passed to all queries
 */
export type ZeroContext = {
	userID: string;
};

// Register context type with Zero
declare module "@rocicorp/zero" {
	interface DefaultTypes {
		context: ZeroContext;
	}
}

// Thread Queries
const threadQueries = {
	/**
	 * Get all threads, ordered by most recently updated
	 */
	all: defineQuery(() => zql.threads.orderBy("updated_at", "desc")),

	/**
	 * Get a single thread by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.threads.where("id", id).limit(1),
	),

	/**
	 * Get threads by status
	 */
	byStatus: defineQuery(
		z.object({ status: z.string() }),
		({ args: { status } }) =>
			zql.threads.where("status", status).orderBy("updated_at", "desc"),
	),

	/**
	 * Get all threads for a specific task (Focus Mode)
	 */
	byTaskId: defineQuery(
		z.object({ taskId: z.string() }),
		({ args: { taskId } }) =>
			zql.threads.where("task_id", taskId).orderBy("updated_at", "desc"),
	),

	/**
	 * Get threads for a task with a specific status
	 */
	byTaskAndStatus: defineQuery(
		z.object({ taskId: z.string(), status: z.string() }),
		({ args: { taskId, status } }) =>
			zql.threads
				.where(({ cmp, and }) =>
					and(cmp("task_id", taskId), cmp("status", status)),
				)
				.orderBy("updated_at", "desc"),
	),

	/**
	 * Get all waiting threads (for orchestrator triage)
	 */
	waiting: defineQuery(() =>
		zql.threads.where("status", "waiting").orderBy("waiting_since", "asc"),
	),

	/**
	 * Get all threads with active work (for orchestrator)
	 * Includes 'active' and 'waiting' threads
	 */
	withActiveWork: defineQuery(() =>
		zql.threads
			.where(({ cmp, or }) =>
				or(cmp("status", "active"), cmp("status", "waiting")),
			)
			.orderBy("updated_at", "desc"),
	),

	/**
	 * Get threads by multiple task IDs (batch query for orchestrator)
	 */
	byTaskIds: defineQuery(
		z.object({ taskIds: z.array(z.string()) }),
		({ args: { taskIds } }) =>
			zql.threads
				.where(({ cmp, or }) => {
					if (taskIds.length === 0) {
						return cmp("task_id", "__none__");
					}
					if (taskIds.length === 1) {
						return cmp("task_id", taskIds[0]);
					}
					const conditions = taskIds.map((id) => cmp("task_id", id));
					return or(...conditions);
				})
				.orderBy("task_id", "asc")
				.orderBy("updated_at", "desc"),
	),

	/**
	 * Get threads awaiting plan approval (status = 'planning')
	 */
	planning: defineQuery(() =>
		zql.threads.where("status", "planning").orderBy("created_at", "desc"),
	),

	/**
	 * Get all threads needing attention (planning OR waiting)
	 */
	needsAttention: defineQuery(() =>
		zql.threads
			.where(({ cmp, or }) =>
				or(cmp("status", "planning"), cmp("status", "waiting")),
			)
			.orderBy("created_at", "desc"),
	),
};

// Message Queries
const messageQueries = {
	/**
	 * Get messages for a specific thread, ordered by creation time
	 */
	byThread: defineQuery(
		z.object({ threadId: z.string() }),
		({ args: { threadId } }) =>
			zql.messages.where("thread_id", threadId).orderBy("created_at", "asc"),
	),
};

// Message Part Queries
const messagePartQueries = {
	/**
	 * Get message parts for a specific message, ordered by part_index
	 */
	byMessage: defineQuery(
		z.object({ messageId: z.string() }),
		({ args: { messageId } }) =>
			zql.messageParts
				.where("message_id", messageId)
				.orderBy("part_index", "asc"),
	),

	/**
	 * Get all message parts for multiple messages (batch query to avoid N+1)
	 * Orders by message_id then part_index for grouping
	 */
	byMessages: defineQuery(
		z.object({ messageIds: z.array(z.string()) }),
		({ args: { messageIds } }) =>
			zql.messageParts
				.where(({ cmp, or }) => {
					// Build OR condition for all message IDs
					if (messageIds.length === 0) {
						// Return impossible condition if no messages
						return cmp("message_id", "__none__");
					}
					if (messageIds.length === 1) {
						return cmp("message_id", messageIds[0]);
					}
					// Build OR chain for multiple messages
					const conditions = messageIds.map((id) => cmp("message_id", id));
					return or(...conditions);
				})
				.orderBy("message_id", "asc")
				.orderBy("part_index", "asc"),
	),
};

// Task Queries
const taskQueries = {
	/**
	 * Get all tasks, ordered by sort order
	 */
	all: defineQuery(() => zql.tasks.orderBy("sort_order", "asc")),

	/**
	 * Get a single task by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.tasks.where("id", id).limit(1),
	),

	/**
	 * Get tasks by status
	 */
	byStatus: defineQuery(
		z.object({ status: z.string() }),
		({ args: { status } }) =>
			zql.tasks.where("status", status).orderBy("sort_order", "asc"),
	),

	/**
	 * Get tasks that are not done (for active task views)
	 */
	active: defineQuery(() =>
		zql.tasks
			.where(({ cmp, or }) =>
				or(
					cmp("status", "inbox"),
					cmp("status", "todo"),
					cmp("status", "in_progress"),
				),
			)
			.orderBy("sort_order", "asc"),
	),

	/**
	 * Get tasks with status='today', ordered by sort order
	 */
	today: defineQuery(() =>
		zql.tasks.where("status", "today").orderBy("sort_order", "asc"),
	),

	/**
	 * Get tasks scheduled for today (status='upcoming' and scheduled_at <= todayEnd)
	 */
	scheduledToday: defineQuery(
		z.object({ todayEnd: z.number() }),
		({ args: { todayEnd } }) =>
			zql.tasks
				.where(({ cmp, and }) =>
					and(cmp("status", "upcoming"), cmp("scheduled_at", "<=", todayEnd)),
				)
				.orderBy("scheduled_at", "asc"),
	),

	/**
	 * Get tasks with status='upcoming', ordered by scheduled_at
	 */
	upcoming: defineQuery(() =>
		zql.tasks.where("status", "upcoming").orderBy("scheduled_at", "asc"),
	),

	/**
	 * Get tasks with status='anytime', ordered by sort order
	 */
	anytime: defineQuery(() =>
		zql.tasks.where("status", "anytime").orderBy("sort_order", "asc"),
	),

	/**
	 * Get tasks with status='someday', ordered by creation date (newest first)
	 */
	someday: defineQuery(() =>
		zql.tasks.where("status", "someday").orderBy("created_at", "desc"),
	),

	/**
	 * Get tasks with status='waiting', ordered by creation date (newest first)
	 */
	waiting: defineQuery(() =>
		zql.tasks.where("status", "waiting").orderBy("created_at", "desc"),
	),

	/**
	 * Get completed tasks (status='done'), ordered by completion date (newest first), limited to 100
	 */
	completed: defineQuery(() =>
		zql.tasks
			.where("status", "done")
			.orderBy("completed_at", "desc")
			.limit(100),
	),

	/**
	 * Get tasks completed today (for orchestrator Done column)
	 */
	completedToday: defineQuery(
		z.object({ todayStartMs: z.number() }),
		({ args: { todayStartMs } }) =>
			zql.tasks
				.where(({ cmp, and }) =>
					and(cmp("status", "done"), cmp("completed_at", ">=", todayStartMs)),
				)
				.orderBy("completed_at", "desc"),
	),

	/**
	 * Get all incomplete tasks (status != 'done') for orchestrator
	 * Shows all tasks regardless of scheduling status
	 */
	incomplete: defineQuery(() =>
		zql.tasks
			.where(({ cmp }) => cmp("status", "!=", "done"))
			.orderBy("sort_order", "asc"),
	),
};

// Habit Queries
const habitQueries = {
	/**
	 * Get all habits, ordered by sort order
	 */
	all: defineQuery(() => zql.habits.orderBy("sort_order", "asc")),

	/**
	 * Get enabled habits only
	 */
	enabled: defineQuery(() =>
		zql.habits.where("enabled", true).orderBy("sort_order", "asc"),
	),

	/**
	 * Get a single habit by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.habits.where("id", id).limit(1),
	),
};

// Habit Entry Queries
const habitEntryQueries = {
	/**
	 * Get all habit entries, ordered by date descending
	 */
	all: defineQuery(() => zql.habitEntries.orderBy("date", "desc")),

	/**
	 * Get entries for a specific habit, ordered by date descending
	 */
	byHabit: defineQuery(
		z.object({ habitId: z.string() }),
		({ args: { habitId } }) =>
			zql.habitEntries.where("habit_id", habitId).orderBy("date", "desc"),
	),

	/**
	 * Get entries for a specific habit within a date range
	 */
	byHabitAndDateRange: defineQuery(
		z.object({
			habitId: z.string(),
			startDate: z.string(),
			endDate: z.string(),
		}),
		({ args: { habitId, startDate, endDate } }) =>
			zql.habitEntries
				.where(({ cmp, and }) =>
					and(
						cmp("habit_id", habitId),
						cmp("date", ">=", startDate),
						cmp("date", "<=", endDate),
					),
				)
				.orderBy("date", "asc"),
	),

	/**
	 * Get a single entry by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.habitEntries.where("id", id).limit(1),
	),

	/**
	 * Get entry for a specific habit and date
	 */
	byHabitAndDate: defineQuery(
		z.object({ habitId: z.string(), date: z.string() }),
		({ args: { habitId, date } }) =>
			zql.habitEntries
				.where(({ cmp, and }) =>
					and(cmp("habit_id", habitId), cmp("date", date)),
				)
				.limit(1),
	),
};

// Goal Queries
const goalQueries = {
	/**
	 * Get all goals, ordered by sort order
	 */
	all: defineQuery(() => zql.goals.orderBy("sort_order", "asc")),

	/**
	 * Get active (non-archived) goals
	 */
	active: defineQuery(() =>
		zql.goals.where("archived", false).orderBy("sort_order", "asc"),
	),

	/**
	 * Get a single goal by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.goals.where("id", id).limit(1),
	),
};

// Goal Check-In Queries
const goalCheckInQueries = {
	/**
	 * Get all goal check-ins, ordered by date descending
	 */
	all: defineQuery(() => zql.goalCheckIns.orderBy("date", "desc")),

	/**
	 * Get check-ins for a specific goal
	 */
	byGoal: defineQuery(
		z.object({ goalId: z.string() }),
		({ args: { goalId } }) =>
			zql.goalCheckIns.where("goal_id", goalId).orderBy("date", "desc"),
	),
};

// Extension Queries
const extensionQueries = {
	/**
	 * Get all extensions
	 */
	all: defineQuery(() => zql.extensions.orderBy("created_at", "desc")),

	/**
	 * Get enabled extensions
	 */
	enabled: defineQuery(() =>
		zql.extensions.where("enabled", true).orderBy("name", "asc"),
	),

	/**
	 * Get a single extension by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.extensions.where("id", id).limit(1),
	),
};

// Tool Registry Queries
const toolRegistryQueries = {
	/**
	 * Get all tools in the registry
	 */
	all: defineQuery(() => zql.toolRegistry.orderBy("name", "asc")),

	/**
	 * Get tools by source type
	 */
	bySource: defineQuery(
		z.object({ source: z.string() }),
		({ args: { source } }) =>
			zql.toolRegistry.where("source", source).orderBy("name", "asc"),
	),

	/**
	 * Get a single tool by name
	 */
	byName: defineQuery(
		z.object({ name: z.string() }),
		({ args: { name } }) =>
			zql.toolRegistry.where("name", name).limit(1),
	),

	/**
	 * Get enabled tools only
	 */
	enabled: defineQuery(() =>
		zql.toolRegistry.where("enabled_default", true).orderBy("name", "asc"),
	),
};

// Approval Queries
const approvalQueries = {
	/**
	 * Get all pending approvals, ordered by creation time (newest first)
	 */
	pending: defineQuery(() =>
		zql.approvals.where("status", "pending").orderBy("created_at", "desc"),
	),

	/**
	 * Get approvals for a specific thread
	 */
	byThread: defineQuery(
		z.object({ threadId: z.string() }),
		({ args: { threadId } }) =>
			zql.approvals.where("thread_id", threadId).orderBy("created_at", "desc"),
	),

	/**
	 * Get all approvals, ordered by creation time (newest first)
	 */
	all: defineQuery(() => zql.approvals.orderBy("created_at", "desc")),
};

// Schedule Queries
const scheduleQueries = {
	/**
	 * Get all schedules, ordered by creation time
	 */
	all: defineQuery(() => zql.schedules.orderBy("created_at", "desc")),

	/**
	 * Get enabled schedules only
	 */
	enabled: defineQuery(() =>
		zql.schedules.where("enabled", true).orderBy("created_at", "desc"),
	),

	/**
	 * Get a single schedule by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.schedules.where("id", id).limit(1),
	),
};

// Schedule Run Queries
const scheduleRunQueries = {
	/**
	 * Get runs for a specific schedule, ordered by start time descending
	 */
	bySchedule: defineQuery(
		z.object({ scheduleId: z.string() }),
		({ args: { scheduleId } }) =>
			zql.scheduleRuns
				.where("schedule_id", scheduleId)
				.orderBy("started_at", "desc"),
	),

	/**
	 * Get recent runs (last 100)
	 */
	recent: defineQuery(() =>
		zql.scheduleRuns.orderBy("started_at", "desc").limit(100),
	),
};

// Settings Queries
const settingsQueries = {
	/**
	 * Get all settings
	 */
	all: defineQuery(() => zql.settings),

	/**
	 * Get a setting by key
	 */
	byKey: defineQuery(z.object({ key: z.string() }), ({ args: { key } }) =>
		zql.settings.where("key", key).limit(1),
	),
};

// Worker Queries
const workerQueries = {
	/**
	 * Get all workers, ordered by creation date
	 */
	all: defineQuery(() => zql.workers.orderBy("created_at", "desc")),

	/**
	 * Get online workers only
	 */
	online: defineQuery(() =>
		zql.workers.where("status", "online").orderBy("last_heartbeat", "desc"),
	),

	/**
	 * Get a single worker by ID
	 */
	byId: defineQuery(z.object({ id: z.string() }), ({ args: { id } }) =>
		zql.workers.where("id", id).limit(1),
	),
};

/**
 * All queries registered with Zero
 */
export const queries = defineQueries({
	threads: threadQueries,
	messages: messageQueries,
	messageParts: messagePartQueries,
	tasks: taskQueries,
	habits: habitQueries,
	habitEntries: habitEntryQueries,
	goals: goalQueries,
	goalCheckIns: goalCheckInQueries,
	extensions: extensionQueries,
	toolRegistry: toolRegistryQueries,
	approvals: approvalQueries,
	settings: settingsQueries,
	schedules: scheduleQueries,
	scheduleRuns: scheduleRunQueries,
	workers: workerQueries,
});

// Export individual query groups
export {
	threadQueries,
	messageQueries,
	messagePartQueries,
	taskQueries,
	habitQueries,
	habitEntryQueries,
	goalQueries,
	goalCheckInQueries,
	extensionQueries,
	toolRegistryQueries,
	approvalQueries,
	settingsQueries,
	scheduleQueries,
	scheduleRunQueries,
	workerQueries,
};
