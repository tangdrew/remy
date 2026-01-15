/**
 * Task types for Eisenhower Matrix task management
 */

export type TaskPriority = "high" | "medium" | "low";

export type TaskStatus =
	| "inbox" // Captured, needs processing
	| "today" // Committed to do today (explicit, auto-rollover)
	| "upcoming" // Scheduled for specific future date (uses scheduled_at)
	| "anytime" // Available, no time commitment
	| "someday" // Maybe later, hidden from daily view
	| "waiting" // Blocked on something/someone
	| "done" // Completed
	| "cancelled"; // Abandoned

export interface Task {
	id: string;
	title: string;
	description?: string;
	dueDate?: Date;
	scheduledAt?: Date;
	priority: TaskPriority;
	status: TaskStatus;
	tags: string[];
	agentActionable?: boolean;
	completed: boolean;
	completedAt?: Date;
	createdAt: Date;
	sortOrder: string | null;
}
