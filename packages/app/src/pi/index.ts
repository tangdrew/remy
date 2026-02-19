/**
 * Pi Integration Layer
 *
 * Provides the main runAgent function using Pi as the agent runtime.
 * Translates Pi events to AgentEvents for Zero persistence and SSE streaming.
 *
 * Key concepts:
 * - Pi handles LLM calls, tool execution, and agent logic
 * - Zero handles state persistence (messages, parts)
 * - StreamingManager handles real-time SSE updates
 * - Conversation history is injected via system prompt context
 */

import {
	createAgentSession,
	AuthStorage,
	ModelRegistry,
	DefaultResourceLoader,
} from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";
import type {
	UserMessage,
	AssistantMessage,
	ToolResultMessage,
	Usage,
} from "@mariozechner/pi-ai";
import { eq } from "drizzle-orm";
import type { AgentEvent } from "@/agent/types";
import { getDb } from "@/db/instance";
import { settings } from "@/db/schema";
import type { MessageWithParts } from "@/db/queries/messages";

// ============================================================================
// HISTORY TRUNCATION CONSTANTS
// ============================================================================

/** Max chars per tool result in normal history injection */
const HISTORY_TOOL_RESULT_LIMIT = 10_000;
/** Max chars per tool result in compact (retry) mode */
const COMPACT_TOOL_RESULT_LIMIT = 2_000;
/** Max history messages to inject in compact mode */
const COMPACT_MAX_MESSAGES = 20;

/** Truncate text to a limit, appending a notice if truncated */
function truncateToolResultText(text: string, limit: number): string {
	if (text.length <= limit) return text;
	return `${text.slice(0, limit)}\n\n[Truncated: ${text.length} chars total, showing first ${limit}]`;
}

/** Options for history injection */
export interface InjectHistoryOptions {
	/** Enable compact mode for retry after context overflow */
	compact?: boolean;
}

// Singleton instances for Pi runtime
let authStorage: AuthStorage | null = null;
let modelRegistry: ModelRegistry | null = null;
let currentResourceLoader: DefaultResourceLoader | null = null;

/**
 * Get or create the shared AuthStorage instance
 */
export function getAuthStorage(): AuthStorage {
	if (!authStorage) {
		authStorage = new AuthStorage();
	}
	return authStorage;
}

/**
 * Get or create the shared ModelRegistry instance
 */
export function getModelRegistry(): ModelRegistry {
	if (!modelRegistry) {
		modelRegistry = new ModelRegistry(getAuthStorage());
	}
	return modelRegistry;
}

/**
 * Get the configured Pi model
 *
 * Priority:
 * 1. Database settings (from UI) - llm_config setting
 * 2. Environment variables - PI_DEFAULT_PROVIDER / PI_DEFAULT_MODEL
 * 3. Defaults - anthropic / claude-sonnet-4-20250514
 */
export async function getPiModel() {
	let provider = process.env.PI_DEFAULT_PROVIDER || "anthropic";
	let modelId =
		process.env.PI_DEFAULT_MODEL ||
		process.env.MODEL_ID ||
		"claude-sonnet-4-5-20250929";

	// Try to read from database settings (takes priority over env vars)
	try {
		const db = getDb();
		const [row] = await db
			.select()
			.from(settings)
			.where(eq(settings.key, "llm_config"))
			.limit(1);

		if (row?.value) {
			const config = row.value as { provider?: string; model?: string };
			if (config.provider) provider = config.provider;
			if (config.model) modelId = config.model;
		}
	} catch {
		// Database may not be initialized yet; fall through to env/defaults
	}

	return getModel(provider as any, modelId as any);
}

/**
 * Resolve API key for a model via ModelRegistry
 *
 * Handles OAuth token refresh automatically. Uses the same auth resolution
 * as createAgentSession (OAuth > API key > env var).
 */
export async function getPiApiKey(
	model: ReturnType<typeof getModel>,
): Promise<string | undefined> {
	const registry = getModelRegistry();
	return registry.getApiKey(model as any);
}

/**
 * Translate Pi agent events to our AgentEvent format
 *
 * Maps Pi's event types to the AgentEvent discriminated union:
 * - message_update (text_delta) → text
 * - message_update (thinking_delta) → reasoning
 * - tool_execution_start → tool_call
 * - tool_execution_end → tool_result
 * - agent_end → done
 */
export function translatePiEvent(piEvent: any): AgentEvent | null {
	const timestamp = new Date();

	switch (piEvent.type) {
		case "message_update": {
			const evt = piEvent.assistantMessageEvent;
			if (!evt) return null;

			if (evt.type === "text_delta") {
				return {
					type: "text",
					content: evt.delta,
					timestamp,
				};
			}

			if (evt.type === "thinking_delta") {
				return {
					type: "reasoning",
					content: evt.delta,
					timestamp,
				};
			}

			return null;
		}

		case "tool_execution_start":
			return {
				type: "tool_call",
				toolCallId: piEvent.toolCallId,
				toolName: piEvent.toolName,
				arguments: piEvent.args || {},
				timestamp,
			};

		case "tool_execution_end":
			return {
				type: "tool_result",
				toolCallId: piEvent.toolCallId,
				toolName: piEvent.toolName,
				result: piEvent.isError
					? undefined
					: piEvent.result?.content?.[0]?.text,
				error: piEvent.isError
					? piEvent.result?.content?.[0]?.text
					: undefined,
				timestamp,
			};

		case "message_end": {
			const msg = piEvent.message;
			if (msg?.stopReason === "error") {
				// Log full message for debugging
				console.error(`[pi] LLM API error (message_end):`, JSON.stringify(msg, null, 2));

				// Try to extract actual error details from the message.
				// Priority: msg.errorMessage (contains raw API error) > msg.content text > generic fallback
				let errorMessage = "LLM API error";

				if (msg.errorMessage) {
					errorMessage = `LLM API error: ${msg.errorMessage}`;
				} else if (msg.content && msg.content.length > 0) {
					const textContent = msg.content
						.filter((c: any) => c.type === "text")
						.map((c: any) => c.text)
						.join("\n");
					if (textContent) {
						errorMessage = `LLM API error: ${textContent}`;
					}
				}

				if (errorMessage === "LLM API error") {
					errorMessage = `LLM API error: The model returned an error (provider: ${msg.provider || "unknown"}, model: ${msg.model || "unknown"}). Check server logs for details.`;
				}

				return {
					type: "error",
					error: errorMessage,
					details: { provider: msg.provider, model: msg.model, usage: msg.usage },
					timestamp,
				};
			}
			return null;
		}

		case "agent_end":
			return {
				type: "done",
				reason: piEvent.messages?.some((m: any) => m.stopReason === "error") ? "error" : "stop",
				timestamp,
			};

		default:
			return null;
	}
}

/**
 * Create an async iterable from Pi session events
 *
 * Bridges Pi's callback-based event subscription to an async iterator
 * that can be consumed with for-await-of.
 */
export async function* piEventStream(
	session: any,
	promptPromise: Promise<void>,
	signal?: AbortSignal,
): AsyncIterable<AgentEvent> {
	const queue: AgentEvent[] = [];
	let resolveWaiting: ((value: AgentEvent | null) => void) | null = null;
	let done = false;

	const unsubscribe = session.subscribe((piEvent: any) => {
		const translated = translatePiEvent(piEvent);
		if (!translated) return;

		if (translated.type === "done") {
			done = true;
		}

		if (resolveWaiting) {
			resolveWaiting(translated);
			resolveWaiting = null;
		} else {
			queue.push(translated);
		}
	});

	// Wire abort signal to unblock the waiting promise
	const onAbort = () => {
		done = true;
		if (resolveWaiting) {
			resolveWaiting({ type: "done", reason: "stop", timestamp: new Date() });
			resolveWaiting = null;
		}
	};
	signal?.addEventListener("abort", onAbort, { once: true });

	// Handle prompt completion (agent might end without an agent_end event in some cases)
	promptPromise
		.then(() => {
			if (!done) {
				done = true;
				const doneEvent: AgentEvent = {
					type: "done",
					reason: "stop",
					timestamp: new Date(),
				};
				if (resolveWaiting) {
					resolveWaiting(doneEvent);
					resolveWaiting = null;
				} else {
					queue.push(doneEvent);
				}
			}
		})
		.catch((error) => {
			done = true;
			const errorEvent: AgentEvent = {
				type: "error",
				error:
					error instanceof Error ? error.message : String(error),
				details: error,
				timestamp: new Date(),
			};
			const doneEvent: AgentEvent = {
				type: "done",
				reason: "error",
				timestamp: new Date(),
			};
			if (resolveWaiting) {
				resolveWaiting(errorEvent);
				resolveWaiting = null;
			} else {
				queue.push(errorEvent);
				queue.push(doneEvent);
			}
		});

	try {
		while (true) {
			if (signal?.aborted) break;
			if (queue.length > 0) {
				const event = queue.shift()!;
				yield event;
				if (event.type === "done") break;
			} else if (done && queue.length === 0) {
				break;
			} else {
				const event = await new Promise<AgentEvent | null>(
					(resolve) => {
						resolveWaiting = resolve;
					},
				);
				if (!event) break;
				if (signal?.aborted) break;
				yield event;
				if (event.type === "done") break;
			}
		}
	} finally {
		signal?.removeEventListener("abort", onAbort);
		unsubscribe();
	}
}

/**
 * Zero-value usage for historical messages where we don't track token counts
 */
const ZERO_USAGE: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/**
 * Inject conversation history into a Pi Agent's internal message state.
 *
 * Uses agent.appendMessage() to add real structured message turns
 * (user, assistant, toolResult) to the agent's state.messages list,
 * which is what gets sent to the LLM on the next prompt() call.
 *
 * This provides 100% lossless context: full text, complete tool arguments,
 * full tool results, and reasoning content.
 *
 * Note: This must be called BEFORE session.prompt(). The agent's internal
 * state.messages is separate from the SessionManager (which is just for
 * file persistence).
 *
 * @returns Number of messages injected
 */
export function injectConversationHistory(
	agent: { appendMessage: (m: any) => void; state: { messages: any[] } },
	messages: MessageWithParts[],
	options?: InjectHistoryOptions,
): number {
	if (messages.length <= 1) return 0;

	const compact = options?.compact ?? false;

	// Remove the last message (assistant placeholder being streamed)
	let history = messages.slice(0, -1);

	// Remove the last user message (will be sent via session.prompt())
	if (history.length > 0 && history[history.length - 1].role === "user") {
		history = history.slice(0, -1);
	}

	if (history.length === 0) return 0;

	// In compact mode, only keep the most recent messages
	if (compact && history.length > COMPACT_MAX_MESSAGES) {
		console.log(
			`[history] Compact mode: trimming ${history.length} messages to last ${COMPACT_MAX_MESSAGES}`,
		);
		history = history.slice(-COMPACT_MAX_MESSAGES);
	}

	// Determine the tool result truncation limit for each message.
	// All historical tool results are always truncated to prevent context overflow.
	// In compact mode: aggressive truncation (2K).
	// In normal mode: moderate truncation (10K) — still generous but prevents
	// huge results (screenshots, large files) from dominating the context.
	const toolResultLimit = compact ? COMPACT_TOOL_RESULT_LIMIT : HISTORY_TOOL_RESULT_LIMIT;

	console.log(
		`[history] Injecting ${history.length} messages into agent state${compact ? " (compact mode)" : ""}, tool result limit: ${toolResultLimit} chars`,
	);

	let count = 0;

	for (const msg of history) {
		if (msg.role === "user") {
			const content = getMessageTextContent(msg);
			if (!content) continue;

			agent.appendMessage({
				role: "user",
				content,
				timestamp: new Date(msg.createdAt).getTime(),
			} as UserMessage);
			count++;
		} else if (msg.role === "assistant") {
			// Include error and interrupted messages too — skipping them can cause consecutive
			// user messages which violates the alternating-turns requirement.
			const piMessages = convertAssistantToPiMessages(msg, toolResultLimit);
			if (piMessages.length > 0) {
				for (const piMsg of piMessages) {
					agent.appendMessage(piMsg);
					count++;
				}
			} else if (msg.status === "error") {
				// Error message with no usable content — inject a minimal
				// placeholder to maintain turn alternation.
				agent.appendMessage({
					role: "assistant",
					content: [{ type: "text", text: "[Error during processing]" }],
					api: "anthropic-messages",
					provider: "anthropic",
					model: "unknown",
					usage: ZERO_USAGE,
					stopReason: "stop",
					timestamp: new Date(msg.createdAt).getTime(),
				} as AssistantMessage);
				count++;
			} else if (msg.status === "interrupted") {
				// Interrupted message with no content (interrupted before any text)
				agent.appendMessage({
					role: "assistant",
					content: [{ type: "text", text: "[Response interrupted by user]" }],
					api: "anthropic-messages",
					provider: "anthropic",
					model: "unknown",
					usage: ZERO_USAGE,
					stopReason: "stop",
					timestamp: new Date(msg.createdAt).getTime(),
				} as AssistantMessage);
				count++;
			}
		}
	}

	console.log(
		`[history] Injected ${count} messages, agent now has ${agent.state.messages.length} total`,
	);

	return count;
}

/**
 * Extract text content from a message (checking parts first, then content field)
 */
function getMessageTextContent(msg: MessageWithParts): string {
	if (msg.parts && msg.parts.length > 0) {
		const textParts = msg.parts
			.filter((p) => p.type === "text" && p.content)
			.map((p) => p.content!);
		if (textParts.length > 0) return textParts.join("\n");
	}
	return msg.content || "";
}

/**
 * Convert a single assistant DB message (with interleaved parts) into
 * properly ordered Pi messages: AssistantMessage(s) + ToolResultMessage(s).
 *
 * The LLM expects alternating turns:
 *   Assistant: [text, toolCall1, toolCall2]
 *   ToolResult: {toolCallId1, result}
 *   ToolResult: {toolCallId2, result}
 *   Assistant: [more text, toolCall3]
 *   ToolResult: {toolCallId3, result}
 *   Assistant: [final text]
 */
function convertAssistantToPiMessages(
	msg: MessageWithParts,
	maxToolResultChars?: number,
): (AssistantMessage | ToolResultMessage)[] {
	const result: (AssistantMessage | ToolResultMessage)[] = [];
	const timestamp = new Date(msg.createdAt).getTime();

	type AssistantContentItem =
		| { type: "text"; text: string }
		| { type: "thinking"; thinking: string }
		| {
				type: "toolCall";
				id: string;
				name: string;
				arguments: Record<string, any>;
			};

	let accumulator: AssistantContentItem[] = [];
	let pendingResults: ToolResultMessage[] = [];

	const flushAccumulator = () => {
		if (accumulator.length > 0) {
			const hasToolCalls = accumulator.some((c) => c.type === "toolCall");
			result.push({
				role: "assistant",
				content: [...accumulator],
				api: "anthropic-messages",
				provider: "anthropic",
				model: "unknown",
				usage: ZERO_USAGE,
				stopReason: hasToolCalls ? "toolUse" : "stop",
				timestamp,
			} as AssistantMessage);
			accumulator = [];
		}
		if (pendingResults.length > 0) {
			result.push(...pendingResults);
			pendingResults = [];
		}
	};

	for (const part of msg.parts) {
		if (
			part.type === "text" ||
			part.type === "reasoning" ||
			part.type === "tool_call"
		) {
			// Flush if we have pending tool results (a new assistant turn starts)
			if (pendingResults.length > 0) {
				flushAccumulator();
			}

			if (part.type === "text" && part.content) {
				accumulator.push({ type: "text", text: part.content });
			} else if (part.type === "reasoning" && part.content) {
				accumulator.push({ type: "thinking", thinking: part.content });
			} else if (part.type === "tool_call") {
				accumulator.push({
					type: "toolCall",
					id: part.tool_call_id || "",
					name: part.tool_name || "",
					arguments:
						(part.tool_arguments as Record<string, any>) || {},
				});

				// Worker tools store the result on the same tool_call part
				// (no separate tool_result part exists). Extract it here.
				if (part.tool_result != null || part.tool_error != null) {
					let resultText = part.tool_result
						? typeof part.tool_result === "string"
							? part.tool_result
							: JSON.stringify(part.tool_result)
						: part.tool_error
							? typeof part.tool_error === "object"
								? JSON.stringify(part.tool_error)
								: String(part.tool_error)
							: "";

					if (maxToolResultChars != null) {
						resultText = truncateToolResultText(resultText, maxToolResultChars);
					}

					pendingResults.push({
						role: "toolResult",
						toolCallId: part.tool_call_id || "",
						toolName: part.tool_name || "",
						content: [{ type: "text", text: resultText }],
						isError: !!part.tool_error,
						timestamp,
					} as ToolResultMessage);
				}
			}
		} else if (part.type === "tool_result") {
			let resultText = part.tool_result
				? typeof part.tool_result === "string"
					? part.tool_result
					: JSON.stringify(part.tool_result)
				: part.tool_error
					? String(part.tool_error)
					: "";

			if (maxToolResultChars != null) {
				resultText = truncateToolResultText(resultText, maxToolResultChars);
			}

			pendingResults.push({
				role: "toolResult",
				toolCallId: part.tool_call_id || "",
				toolName: part.tool_name || "",
				content: [{ type: "text", text: resultText }],
				isError: !!part.tool_error,
				timestamp,
			} as ToolResultMessage);
		}
	}

	// Filter out orphaned tool calls (tool_call with no matching tool_result,
	// which can happen when a run is interrupted mid-tool-execution).
	// The LLM expects every toolCall to have a corresponding toolResult.
	const toolCallIds = new Set(
		accumulator
			.filter((c) => c.type === "toolCall")
			.map((c) => (c as { id: string }).id),
	);
	const pendingResultIds = new Set(
		pendingResults.map((r) => r.toolCallId),
	);
	if (toolCallIds.size > pendingResultIds.size) {
		// Some tool calls have no results — remove them from accumulator
		accumulator = accumulator.filter(
			(c) => c.type !== "toolCall" || pendingResultIds.has((c as { id: string }).id),
		);
	}

	// Flush remaining accumulated content
	flushAccumulator();

	// If no content was produced (e.g., all empty text parts), fall back to msg.content
	if (result.length === 0 && msg.content) {
		result.push({
			role: "assistant",
			content: [{ type: "text", text: msg.content }],
			api: "anthropic-messages",
			provider: "anthropic",
			model: "unknown",
			usage: ZERO_USAGE,
			stopReason: "stop",
			timestamp,
		} as AssistantMessage);
	}

	return result;
}

/**
 * Create a Pi agent session with custom tools
 */
export async function createPiSession(
	customTools: any[],
	systemPrompt?: string,
) {
	const model = await getPiModel();

	const resourceLoader = new DefaultResourceLoader({
		noSkills: true,
		noPromptTemplates: true,
		noThemes: true,
		additionalExtensionPaths: [`${process.cwd()}/.remy/extensions`],
		...(systemPrompt ? { systemPrompt } : {}),
	});
	currentResourceLoader = resourceLoader;

	// Must reload before passing to createAgentSession — when a resourceLoader
	// is provided, createAgentSession skips its own reload() call, so extensions
	// from ~/.pi/agent/extensions/ and additionalExtensionPaths won't be discovered.
	await resourceLoader.reload();

	const { session } = await createAgentSession({
		authStorage: getAuthStorage(),
		modelRegistry: getModelRegistry(),
		model,
		customTools,
		tools: [], // Don't use Pi's built-in coding tools (read, edit, etc.)
		resourceLoader,
	});
	return session;
}

/**
 * Get the current resource loader instance (for extension reload)
 */
export function getResourceLoader(): DefaultResourceLoader | null {
	return currentResourceLoader;
}
