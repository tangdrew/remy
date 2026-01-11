import { relations } from "drizzle-orm/relations";
import { schedules, scheduleRuns, threads, tasks, toolCalls, messages, messageParts, approvals, clients, clientSubscriptions, sessionMappings, habits, habitEntries } from "./schema";

export const scheduleRunsRelations = relations(scheduleRuns, ({one}) => ({
	schedule: one(schedules, {
		fields: [scheduleRuns.scheduleId],
		references: [schedules.id]
	}),
}));

export const schedulesRelations = relations(schedules, ({many}) => ({
	scheduleRuns: many(scheduleRuns),
}));

export const tasksRelations = relations(tasks, ({one}) => ({
	thread: one(threads, {
		fields: [tasks.threadId],
		references: [threads.id]
	}),
}));

export const threadsRelations = relations(threads, ({many}) => ({
	tasks: many(tasks),
	toolCalls: many(toolCalls),
	messages: many(messages),
	approvals: many(approvals),
	clientSubscriptions: many(clientSubscriptions),
	sessionMappings: many(sessionMappings),
}));

export const toolCallsRelations = relations(toolCalls, ({one}) => ({
	thread: one(threads, {
		fields: [toolCalls.threadId],
		references: [threads.id]
	}),
}));

export const messagePartsRelations = relations(messageParts, ({one}) => ({
	message: one(messages, {
		fields: [messageParts.messageId],
		references: [messages.id]
	}),
}));

export const messagesRelations = relations(messages, ({one, many}) => ({
	messageParts: many(messageParts),
	thread: one(threads, {
		fields: [messages.threadId],
		references: [threads.id]
	}),
}));

export const approvalsRelations = relations(approvals, ({one}) => ({
	thread: one(threads, {
		fields: [approvals.threadId],
		references: [threads.id]
	}),
}));

export const clientSubscriptionsRelations = relations(clientSubscriptions, ({one}) => ({
	client: one(clients, {
		fields: [clientSubscriptions.clientId],
		references: [clients.id]
	}),
	thread: one(threads, {
		fields: [clientSubscriptions.threadId],
		references: [threads.id]
	}),
}));

export const clientsRelations = relations(clients, ({many}) => ({
	clientSubscriptions: many(clientSubscriptions),
}));

export const sessionMappingsRelations = relations(sessionMappings, ({one}) => ({
	thread: one(threads, {
		fields: [sessionMappings.threadId],
		references: [threads.id]
	}),
}));

export const habitEntriesRelations = relations(habitEntries, ({one}) => ({
	habit: one(habits, {
		fields: [habitEntries.habitId],
		references: [habits.id]
	}),
}));

export const habitsRelations = relations(habits, ({many}) => ({
	habitEntries: many(habitEntries),
}));