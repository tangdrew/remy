/**
 * Thread and message types for agent conversations
 */

export type ThreadStatus = "active" | "archived" | "resolved";

export type MessageRole = "user" | "assistant";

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
}
