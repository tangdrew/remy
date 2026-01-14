/**
 * Task types for Eisenhower Matrix task management
 */

export type TaskPriority = "high" | "medium" | "low";

export type TaskQuadrant =
	| "do-first"
	| "schedule"
	| "delegate"
	| "delete"
	| "inbox";

export interface Task {
	id: string;
	title: string;
	description?: string;
	dueDate?: Date;
	priority: TaskPriority;
	quadrant: TaskQuadrant;
	tags: string[];
	agentActionable?: boolean;
	completed: boolean;
	createdAt: Date;
	sortOrder: string | null;
}
