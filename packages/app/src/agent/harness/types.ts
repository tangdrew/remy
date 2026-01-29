/**
 * Agent Harness Abstraction Layer
 *
 * Provides a unified interface for running agents across different SDKs
 * (Vercel AI SDK, Claude Code, etc.) while maintaining Zero as the source of truth.
 */

import type { JsonSchema } from "@remy/core/types/tool";

/**
 * Harness types for multi-SDK support
 */
export type HarnessType = "vercel" | "claude-code";

/**
 * Conversation message for history
 */
export interface ConversationMessage {
	role: "user" | "assistant" | "tool";
	content: string | MessageContent[];
	timestamp?: Date;
}

/**
 * Message content parts (for multi-part messages)
 */
export type MessageContent =
	| { type: "text"; text: string }
	| {
			type: "tool-call";
			toolCallId: string;
			toolName: string;
			input: Record<string, unknown>;
	  }
	| {
			type: "tool-result";
			toolCallId: string;
			toolName: string;
			output: unknown;
			error?: string;
	  };

/**
 * Tool result content for conversation history
 */
export interface ToolResultContent {
	toolCallId: string;
	toolName: string;
	output?: unknown;
	error?: string;
}

/**
 * Tool definition for harness abstraction layer
 */
export interface HarnessToolDefinition {
	name: string;
	description: string;
	parameters: JsonSchema;
	execute: (args: Record<string, unknown>) => Promise<unknown>;
	annotations?: {
		destructiveHint?: boolean;
		readOnlyHint?: boolean;
		idempotentHint?: boolean;
		approvalTimeoutMs?: number;
	};
}

/**
 * Tool call decision for approval flow
 */
export interface ToolCallDecision {
	toolCallId: string;
	approved: boolean;
	reason?: string;
}

/**
 * Tool call information
 */
export interface ToolCall {
	id: string;
	toolName: string;
	arguments: Record<string, unknown>;
	timestamp: Date;
}

/**
 * Agent event types (discriminated union)
 */
export type AgentEvent =
	| {
			type: "session_init";
			sessionId: string;
			timestamp: Date;
	  }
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

/**
 * Harness capabilities for feature detection
 */
export interface HarnessCapabilities {
	/** Supports streaming responses */
	streaming: boolean;

	/** Supports tool approval flow */
	toolApproval: boolean;

	/** Supports multi-turn conversations */
	conversationHistory: boolean;

	/** Supports session management */
	sessions: boolean;

	/** Maximum steps per run */
	maxSteps?: number;

	/** Supported tool types */
	supportedTools?: string[];
}

/**
 * Agent run parameters
 */
export interface AgentRunParams {
	/** Primary user prompt */
	prompt: string;

	/** System prompt override */
	systemPrompt?: string;

	/** Conversation history */
	messages?: ConversationMessage[];

	/** Session ID for continuity */
	sessionId?: string;

	/** Tools available to the agent */
	tools: Record<string, HarnessToolDefinition>;

	/** Maximum steps before stopping */
	maxSteps?: number;

	/** Timeout in milliseconds */
	timeoutMs?: number;

	/** Hook called before tool execution (for approval flow) */
	onToolCall?: (call: ToolCall) => Promise<ToolCallDecision>;

	/** Hook called for each event */
	onEvent?: (event: AgentEvent) => void | Promise<void>;
}

/**
 * Core agent harness interface
 *
 * All harness implementations must provide:
 * - run() method that returns an async iterable of events
 * - optional getCapabilities() for feature detection
 */
export interface AgentHarness {
	/**
	 * Run the agent and return an async iterable of events
	 *
	 * @param params - Agent run parameters
	 * @returns AsyncIterable of agent events
	 */
	run(params: AgentRunParams): AsyncIterable<AgentEvent>;

	/**
	 * Get harness capabilities (optional)
	 *
	 * @returns Capabilities supported by this harness
	 */
	getCapabilities?(): HarnessCapabilities;
}

/**
 * Harness configuration (type-specific options)
 */
export interface HarnessConfig {
	/** Harness type */
	type: HarnessType;

	/** Vercel AI SDK specific options */
	vercel?: {
		modelId?: string;
		temperature?: number;
		maxTokens?: number;
	};

	/** Claude Code specific options */
	claudeCode?: {
		/** Allow read-only built-in tools (Glob, Grep, Read) */
		allowBuiltInTools?: boolean;
		/** Custom tool restrictions */
		toolRestrictions?: string[];
	};
}
