import { relations } from "drizzle-orm/relations";
import { threads, messages, schedules, scheduleRuns, sessionMappings, tasks, clients, clientSubscriptions, approvals, toolCalls } from "./schema";

export const messagesRelations = relations(messages, ({one}) => ({
	thread: one(threads, {
		fields: [messages.threadId],
		references: [threads.id]
	}),
}));

export const threadsRelations = relations(threads, ({many}) => ({
	messages: many(messages),
	sessionMappings: many(sessionMappings),
	tasks: many(tasks),
	clientSubscriptions: many(clientSubscriptions),
	approvals: many(approvals),
	toolCalls: many(toolCalls),
}));

export const scheduleRunsRelations = relations(scheduleRuns, ({one}) => ({
	schedule: one(schedules, {
		fields: [scheduleRuns.scheduleId],
		references: [schedules.id]
	}),
}));

export const schedulesRelations = relations(schedules, ({many}) => ({
	scheduleRuns: many(scheduleRuns),
}));

export const sessionMappingsRelations = relations(sessionMappings, ({one}) => ({
	thread: one(threads, {
		fields: [sessionMappings.threadId],
		references: [threads.id]
	}),
}));

export const tasksRelations = relations(tasks, ({one}) => ({
	thread: one(threads, {
		fields: [tasks.threadId],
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

export const approvalsRelations = relations(approvals, ({one}) => ({
	thread: one(threads, {
		fields: [approvals.threadId],
		references: [threads.id]
	}),
}));

export const toolCallsRelations = relations(toolCalls, ({one}) => ({
	thread: one(threads, {
		fields: [toolCalls.threadId],
		references: [threads.id]
	}),
}));