import { relations } from "drizzle-orm/relations";
import { schedules, scheduleRuns, messages, messageParts, threads, habits, habitEntries, approvals } from "./schema";

export const scheduleRunsRelations = relations(scheduleRuns, ({one}) => ({
	schedule: one(schedules, {
		fields: [scheduleRuns.scheduleId],
		references: [schedules.id]
	}),
}));

export const schedulesRelations = relations(schedules, ({many}) => ({
	scheduleRuns: many(scheduleRuns),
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

export const threadsRelations = relations(threads, ({many}) => ({
	messages: many(messages),
	approvals: many(approvals),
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

export const approvalsRelations = relations(approvals, ({one}) => ({
	thread: one(threads, {
		fields: [approvals.threadId],
		references: [threads.id]
	}),
}));