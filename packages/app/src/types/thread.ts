/**
 * Thread and message types for agent conversations
 */

export type ThreadStatus =
	| "planning"
	| "active"
	| "waiting"
	| "archived"
	| "resolved"
	| "failed";

export type MessageRole = "user" | "assistant";

export type ThreadWaitingType = "question" | "approval" | "manual";

export type ThreadAssignedBy = "user" | "bulk" | "schedule" | "label";

export interface ThreadPlanStep {
	id: string;
	title: string;
	description?: string;
	status: "pending" | "running" | "completed" | "failed";
}

export interface ThreadPlan {
	steps: ThreadPlanStep[];
	confidence: "high" | "medium" | "low";
	questions?: string[];
}

export interface MarkdownPlan {
	markdown: string;
}

export type PlanData = ThreadPlan | MarkdownPlan;

export function isMarkdownPlan(plan: PlanData): plan is MarkdownPlan {
	return "markdown" in plan && typeof (plan as MarkdownPlan).markdown === "string";
}

export function isLegacyPlan(plan: PlanData): plan is ThreadPlan {
	return "steps" in plan && Array.isArray((plan as ThreadPlan).steps);
}

export interface ToolCall {
	id: string;
	name: string;
	parameters: Record<string, unknown>;
	result?: unknown;
}

export interface Message {
	id: string;
	threadId: string;
	role: MessageRole;
	content: string;
	timestamp: Date;
	toolCalls?: ToolCall[];
}

export interface Thread {
	id: string;
	title: string;
	preview: string;
	createdAt: Date;
	updatedAt: Date;
	status: ThreadStatus;
	messageCount: number;
	// Focus Mode fields
	taskId?: string;
	waitingReason?: string;
	waitingSince?: Date;
	waitingType?: ThreadWaitingType;
	// AI Task Assignment fields
	plan?: PlanData;
	planApprovedAt?: Date;
	assignedAt?: Date;
	assignedBy?: ThreadAssignedBy;
}

/**
 * Task execution state computed from its threads
 * - idle: No threads, or all threads completed
 * - active: At least one thread is active
 * - blocked: No active threads, at least one waiting
 */
export type TaskExecutionState = "idle" | "active" | "blocked";
