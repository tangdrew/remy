/**
 * Thread and message types for agent conversations
 */

export type ThreadStatus = "active" | "waiting" | "archived" | "resolved";

export type MessageRole = "user" | "assistant";

export type ThreadWaitingType = "question" | "approval" | "manual";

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
}

/**
 * Task execution state computed from its threads
 * - idle: No threads, or all threads completed
 * - active: At least one thread is active
 * - blocked: No active threads, at least one waiting
 */
export type TaskExecutionState = "idle" | "active" | "blocked";
