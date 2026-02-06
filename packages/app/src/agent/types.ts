/**
 * Agent Types - Shared types for agent event handling
 *
 * These types are used across the agent system for event translation,
 * streaming, and Zero persistence.
 */

/**
 * Agent event types (discriminated union)
 */
export type AgentEvent =
	| {
			type: "text";
			content: string;
			timestamp: Date;
	  }
	| {
			type: "reasoning";
			content: string;
			timestamp: Date;
	  }
	| {
			type: "tool_call";
			toolCallId: string;
			toolName: string;
			arguments: Record<string, unknown>;
			timestamp: Date;
	  }
	| {
			type: "tool_result";
			toolCallId: string;
			toolName: string;
			arguments?: Record<string, unknown>;
			result?: unknown;
			error?: string;
			timestamp: Date;
	  }
	| {
			type: "error";
			error: string;
			details?: unknown;
			timestamp: Date;
	  }
	| {
			type: "done";
			reason: "max_steps" | "stop" | "tool_exit" | "error";
			timestamp: Date;
	  };

/**
 * Reasoning content accumulation state
 */
export interface ReasoningState {
	partIndex: number;
	partId: string;
	content: string;
}
