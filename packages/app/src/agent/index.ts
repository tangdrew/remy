/**
 * Agent Runner - Main agent execution with streaming support
 *
 * Handles:
 * - Creating agent configurations with model and settings
 * - Running agent with streamText and worker tools
 * - Managing streaming state and database updates
 * - Converting database messages to AI SDK format
 * - Tool execution and result handling
 */

import type { LanguageModel, ModelMessage, Tool } from "ai";
import { stepCountIs, streamText } from "ai";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { createPart, updatePart } from "@/db/queries/message-parts";
import {
	getThreadMessagesWithParts,
	type MessageWithParts,
	updateMessage,
} from "@/db/queries/messages";
import { threads } from "@/db/schema";
import {
	clearToolExecutionContext,
	getToolExecutionContext,
	setToolExecutionContext,
} from "@/mcp/executor";
import { streamingManager } from "@/streaming/manager";
import {
	type AgentEvent,
	type ConversationMessage,
	createHarness,
	type HarnessToolDefinition,
	type HarnessType,
	type MessageContent,
	type ReasoningState,
} from "./harness";
import {
	getClaudeSessionId,
	updateClaudeSessionId,
} from "@/db/queries/threads";
import { createModel, getDefaultModelConfig } from "./model-factory";
import { createPlanStepTool } from "./plan-tracker";
import { createThreadControlTools } from "./thread-control";

/**
 * Agent configuration
 */
export interface AgentConfig {
	model: LanguageModel;
	maxSteps: number;
	systemPrompt: string;
}

/**
 * Default system prompt for the agent
 */
const DEFAULT_SYSTEM_PROMPT = `You are a helpful AI assistant with access to tools.
When using tools, explain what you're doing and why.
Be concise but thorough in your responses.

## Requesting User Input

When you need information from the user to proceed, use the request_user_input tool:
- Call request_user_input when you're missing required details (dates, names, preferences)
- Call request_user_input when you need a decision or choice from the user
- Call request_user_input when instructions are ambiguous and you need clarification

IMPORTANT: After calling request_user_input, STOP and wait. Do not continue with other actions.
The thread will be paused until the user responds. Your message should clearly explain what you need.`;

/**
 * Create an agent configuration
 *
 * @param config - Optional configuration overrides
 * @returns Agent configuration with model, maxSteps, and systemPrompt
 */
export function createAgent(config?: {
	maxSteps?: number;
	systemPrompt?: string;
}): AgentConfig {
	return {
		model: createModel(getDefaultModelConfig()),
		maxSteps: config?.maxSteps ?? 100,
		systemPrompt: config?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
	};
}

/**
 * Run agent with streaming support
 *
 * This function implements the parts-based streaming model:
 * - Creates message parts in database
 * - Emits real-time deltas via streamingManager
 * - Handles text, tool calls, and tool results as separate parts
 *
 * @param threadId - Thread ID for conversation context
 * @param assistantMessageId - Pre-created assistant message ID
 * @param agentConfig - Agent configuration from createAgent
 * @param workerTools - Worker tools from createWorkerTools
 */
export async function runAgentWithStreaming(
	threadId: string,
	assistantMessageId: string,
	agentConfig: AgentConfig,
	workerTools: Record<string, Tool>,
): Promise<void> {
	console.log(
		`[agent] Starting streaming for message ${assistantMessageId} in thread ${threadId}`,
	);

	// Note: The caller (thread.run endpoint) ensures user and assistant messages
	// exist in the database before calling this function.

	// Add plan step tracking tool and thread control tools
	const planStepTool = createPlanStepTool(threadId);
	const threadControlTools = createThreadControlTools(threadId);
	const allTools = { ...workerTools, ...planStepTool, ...threadControlTools };

	// Get conversation history with parts
	const messages = await getThreadMessagesWithParts(threadId);
	const modelMessages = convertToModelMessages(messages);

	let textContent = "";
	let textPartId: string | null = null;

	// Set up tool execution context so executeOnWorker can create message parts
	// nextPartIndex starts at 1 because text part is always part 0
	setToolExecutionContext({
		messageId: assistantMessageId,
		threadId,
		nextPartIndex: 1,
	});

	try {
		// Create initial text part (always part 0)
		const textPart = await createPart({
			messageId: assistantMessageId,
			partIndex: 0,
			type: "text",
			status: "streaming",
			content: "",
		});
		textPartId = textPart.id;

		// Note: streamingManager.startStream should be called by the server before this function
		// Add the initial text part to the stream
		streamingManager.addPart(assistantMessageId, 0, {
			type: "text",
			status: "streaming",
		});

		// Use AI SDK streamText
		const result = streamText({
			model: agentConfig.model,
			system: agentConfig.systemPrompt,
			messages: modelMessages,
			tools: allTools,
			stopWhen: stepCountIs(agentConfig.maxSteps),
			onStepFinish: async ({ toolCalls, toolResults }) => {
				const execContext = getToolExecutionContext();

				// Track tool call arguments by toolCallId for use in result parts
				const toolCallArgsMap = new Map<string, unknown>();

				// Create tool_call parts for built-in tools (non-worker tools)
				// Worker tools create their own parts via executeOnWorker
				if (toolCalls && toolCalls.length > 0) {
					for (const tc of toolCalls) {
						// Store arguments for later use in tool_result
						const args = "input" in tc ? tc.input : undefined;
						toolCallArgsMap.set(tc.toolCallId, args);

						// Check if this is a worker tool (has remy: prefix or was already created)
						// Worker tool names follow pattern: remy__workerId__toolName
						const isWorkerTool = tc.toolName.startsWith("remy__");

						if (!isWorkerTool && execContext) {
							// This is a built-in tool - create tool_call part
							const partIndex = execContext.nextPartIndex++;

							await createPart({
								messageId: assistantMessageId,
								partIndex,
								type: "tool_call",
								status: "completed",
								toolCallId: tc.toolCallId,
								toolName: tc.toolName,
								toolArguments: args,
							});

							// Notify streaming manager
							streamingManager.addPart(assistantMessageId, partIndex, {
								type: "tool_call",
								status: "completed",
								tool_call_id: tc.toolCallId,
								tool_name: tc.toolName,
							});
							streamingManager.completePart(assistantMessageId, partIndex);

							console.log(
								`[agent] Created tool_call part ${partIndex}: ${tc.toolName} (${tc.toolCallId})`,
							);
						} else {
							console.log(
								`[agent] Tool call completed: ${tc.toolName} (${tc.toolCallId})`,
							);
						}
					}
				}

				// Handle tool results - create tool_result parts with toolName
				if (toolResults && toolResults.length > 0) {
					for (const tr of toolResults) {
						// Get next part index from context
						const partIndex = execContext ? execContext.nextPartIndex++ : 0;

						// Get the original tool call arguments
						const toolArgs = toolCallArgsMap.get(tr.toolCallId);

						// Create tool_result part in database with toolName
						// AI SDK uses 'output' for the result value
						await createPart({
							messageId: assistantMessageId,
							partIndex,
							type: "tool_result",
							status: "completed",
							toolCallId: tr.toolCallId,
							toolName: tr.toolName,
							toolArguments: toolArgs,
							toolResult: "output" in tr ? tr.output : undefined,
							toolError: "error" in tr && tr.error ? tr.error : undefined,
						});

						// Notify streaming manager
						streamingManager.addPart(assistantMessageId, partIndex, {
							type: "tool_result",
							status: "completed",
							tool_call_id: tr.toolCallId,
							tool_name: tr.toolName,
						});
						streamingManager.completePart(assistantMessageId, partIndex);

						console.log(
							`[agent] Tool result part ${partIndex}: ${tr.toolName} (${tr.toolCallId})`,
						);
					}
				}
			},
		});

		// Stream text deltas
		for await (const chunk of result.textStream) {
			textContent += chunk;
			streamingManager.pushDelta(assistantMessageId, 0, chunk); // Text is always part 0
		}

		// Wait for all steps to complete
		await result.steps;

		// Update text part with final content
		if (textPartId) {
			await updatePart(textPartId, {
				content: textContent,
				status: "completed",
			});
		}
		streamingManager.completePart(assistantMessageId, 0);

		// Update message status to completed
		await updateMessage(assistantMessageId, { status: "completed" });
		streamingManager.completeStream(assistantMessageId);

		console.log(
			`[agent] Streaming completed for message ${assistantMessageId}`,
		);

		// Schedule cleanup after delay
		streamingManager.cleanup(assistantMessageId);
	} catch (error) {
		const errorMessage =
			error instanceof Error ? error.message : "Unknown error";
		console.error(
			`[agent] Streaming error for message ${assistantMessageId}:`,
			errorMessage,
		);

		// Update message to error status
		await updateMessage(assistantMessageId, {
			status: "error",
			error: errorMessage,
		});

		// Notify streaming manager of error
		streamingManager.errorStream(assistantMessageId, errorMessage);

		throw error;
	} finally {
		// Always clear the tool execution context
		clearToolExecutionContext();
	}
}

/**
 * Run agent with harness abstraction
 *
 * This function uses the harness abstraction layer to run agents across different SDKs
 * (Vercel AI SDK, Claude Code, etc.) while maintaining Zero as the source of truth.
 *
 * @param threadId - Thread ID for conversation context
 * @param assistantMessageId - Pre-created assistant message ID
 * @param workerTools - Worker tools from createWorkerTools
 * @param harnessType - Harness type to use (defaults to 'vercel')
 * @param systemPrompt - Optional system prompt override
 */
export async function runAgentWithHarness(
	threadId: string,
	assistantMessageId: string,
	workerTools: Record<string, Tool>,
	harnessType: HarnessType = "vercel",
	systemPrompt?: string,
): Promise<void> {
	console.log(
		`[agent] Starting harness (${harnessType}) for message ${assistantMessageId} in thread ${threadId}`,
	);
	console.log(
		`[agent] Worker tools available: ${Object.keys(workerTools).length} tools: [${Object.keys(workerTools).slice(0, 10).join(", ")}${Object.keys(workerTools).length > 10 ? "..." : ""}]`,
	);

	// Create harness instance
	const harness = createHarness({ type: harnessType });

	// Get existing Claude session ID for conversation continuity (claude-code harness only)
	let existingSessionId: string | null = null;
	if (harnessType === "claude-code") {
		existingSessionId = await getClaudeSessionId(threadId);
		if (existingSessionId) {
			console.log(
				`[agent] Found existing Claude session ID: ${existingSessionId}`,
			);
		} else {
			console.log(`[agent] No existing Claude session ID, starting new session`);
		}
	}

	// Add plan step tracking tool and thread control tools (same as runAgentWithStreaming)
	const planStepTool = createPlanStepTool(threadId);
	const threadControlTools = createThreadControlTools(threadId);
	const allTools = { ...workerTools, ...planStepTool, ...threadControlTools };

	// Convert all tools to harness format
	const harnessTools: Record<string, HarnessToolDefinition> = {};
	for (const [name, tool] of Object.entries(allTools)) {
		harnessTools[name] = {
			name,
			description: tool.description || "",
			parameters: tool.inputSchema || { type: "object", properties: {} },
			execute: tool.execute as (
				args: Record<string, unknown>,
			) => Promise<unknown>,
		};
	}

	// Get conversation history
	const messages = await getThreadMessagesWithParts(threadId);
	const conversationMessages = convertToConversationMessages(messages);

	// Get the last user message as prompt
	const lastUserMessage = messages.filter((m) => m.role === "user").pop();

	// Extract user prompt - check both direct content and message parts
	let userPrompt = lastUserMessage?.content || "";
	if (!userPrompt && lastUserMessage?.parts) {
		// Try to get content from text parts
		const textPart = lastUserMessage.parts.find((p) => p.type === "text");
		userPrompt = textPart?.content || "";
	}

	if (!userPrompt) {
		console.error(`[agent] No user prompt found for thread ${threadId}`);
		throw new Error("No user prompt found");
	}

	console.log(`[agent] User prompt: ${userPrompt.substring(0, 100)}...`);

	// Build set of worker tool names to avoid duplicate parts in handleAgentEvent
	const workerToolNames = new Set(Object.keys(workerTools));

	// Set up tool execution context
	setToolExecutionContext({
		messageId: assistantMessageId,
		threadId,
		nextPartIndex: 1, // Text part is always 0
	});

	// Track current text part for interleaving text and tool calls
	let currentTextContent = "";
	let currentTextPartId: string | null = null;
	let currentTextPartIndex = 0;
	let currentReasoningState: ReasoningState | null = null;

	try {
		// Create initial text part (always part 0)
		const textPart = await createPart({
			messageId: assistantMessageId,
			partIndex: 0,
			type: "text",
			status: "streaming",
			content: "",
		});
		currentTextPartId = textPart.id;

		// Add the initial text part to the stream
		streamingManager.addPart(assistantMessageId, 0, {
			type: "text",
			status: "streaming",
		});

		// Run harness and process events
		for await (const event of harness.run({
			prompt: userPrompt,
			systemPrompt: systemPrompt || DEFAULT_SYSTEM_PROMPT,
			tools: harnessTools,
			messages: conversationMessages,
			maxSteps: 100,
			sessionId: existingSessionId ?? undefined,
		})) {
			// Handle session_init event to capture and save the session ID
			if (event.type === "session_init" && harnessType === "claude-code") {
				console.log(
					`[agent] Received session_init, saving session ID: ${event.sessionId}`,
				);
				await updateClaudeSessionId(threadId, event.sessionId);
			}

			await handleAgentEvent(
				event,
				assistantMessageId,
				(delta) => {
					currentTextContent += delta;
				},
				workerToolNames,
				// Callbacks for text part interleaving and reasoning state
				{
					getCurrentTextPartIndex: () => currentTextPartIndex,
					onBeforeToolPart: async () => {
						// Complete current text part before tool parts
						if (currentTextPartId && currentTextContent) {
							await updatePart(currentTextPartId, {
								content: currentTextContent,
								status: "completed",
							});
							streamingManager.completePart(assistantMessageId, currentTextPartIndex);
						} else if (currentTextPartId && !currentTextContent) {
							// Empty text part - just complete it
							await updatePart(currentTextPartId, { status: "completed" });
							streamingManager.completePart(assistantMessageId, currentTextPartIndex);
						}
					},
					onAfterToolPart: async () => {
						// Create a new text part after tool parts for subsequent text
						const execContext = getToolExecutionContext();
						if (!execContext) return;
						currentTextPartIndex = execContext.nextPartIndex++;
						currentTextContent = "";
						const newTextPart = await createPart({
							messageId: assistantMessageId,
							partIndex: currentTextPartIndex,
							type: "text",
							status: "streaming",
							content: "",
						});
						currentTextPartId = newTextPart.id;
						streamingManager.addPart(assistantMessageId, currentTextPartIndex, {
							type: "text",
							status: "streaming",
						});
					},
					getReasoningState: () => currentReasoningState,
					setReasoningState: (state) => { currentReasoningState = state; },
				},
			);
		}

		// Finalize any in-progress reasoning part
		const finalReasoningState = currentReasoningState as ReasoningState | null;
		if (finalReasoningState) {
			await updatePart(finalReasoningState.partId, {
				content: finalReasoningState.content,
				status: "completed",
			});
			streamingManager.completePart(assistantMessageId, finalReasoningState.partIndex);
			currentReasoningState = null;
		}

		// Update final text part with remaining content
		if (currentTextPartId) {
			await updatePart(currentTextPartId, {
				content: currentTextContent,
				status: "completed",
			});
		}
		streamingManager.completePart(assistantMessageId, currentTextPartIndex);

		// Update message status to completed
		await updateMessage(assistantMessageId, { status: "completed" });
		streamingManager.completeStream(assistantMessageId);

		console.log(
			`[agent] Harness execution completed for message ${assistantMessageId}`,
		);

		// Schedule cleanup
		streamingManager.cleanup(assistantMessageId);
	} catch (error) {
		const errorMessage =
			error instanceof Error ? error.message : "Unknown error";
		console.error(
			`[agent] Harness error for message ${assistantMessageId}:`,
			errorMessage,
		);

		// Update message to error status
		await updateMessage(assistantMessageId, {
			status: "error",
			error: errorMessage,
		});

		// Notify streaming manager of error
		streamingManager.errorStream(assistantMessageId, errorMessage);

		throw error;
	} finally {
		// Always clear the tool execution context
		clearToolExecutionContext();
	}
}

/**
 * Text part interleaving callbacks for handleAgentEvent
 */
interface TextPartCallbacks {
	/** Get the current text part index for pushing deltas */
	getCurrentTextPartIndex: () => number;
	/** Called before creating tool parts - completes current text part */
	onBeforeToolPart: () => Promise<void>;
	/** Called after creating tool parts - creates new text part */
	onAfterToolPart: () => Promise<void>;
	/** Get/set reasoning state for accumulating thinking deltas */
	getReasoningState: () => ReasoningState | null;
	setReasoningState: (state: ReasoningState | null) => void;
}

/**
 * Tracks pending tool_call parts by toolCallId,
 * so tool_result events can mark the corresponding tool_call as completed
 * in both the SSE stream and the database.
 */
const pendingToolCallParts = new Map<string, { partIndex: number; partId: string }>();

/**
 * Handle agent events from harness
 *
 * Persists events to Zero and broadcasts via streamingManager.
 * Skips creating tool_call/tool_result parts for worker tools since
 * the worker system (executeOnWorker) already creates those parts.
 */
async function handleAgentEvent(
	event: AgentEvent,
	assistantMessageId: string,
	onTextDelta: (delta: string) => void,
	workerToolNames: Set<string> = new Set(),
	textPartCallbacks?: TextPartCallbacks,
): Promise<void> {
	const execContext = getToolExecutionContext();

	// Finalize any in-progress reasoning part when transitioning to non-reasoning events
	const finalizeReasoning = async () => {
		const reasoningState = textPartCallbacks?.getReasoningState();
		if (reasoningState) {
			await updatePart(reasoningState.partId, {
				content: reasoningState.content,
				status: "completed",
			});
			streamingManager.completePart(assistantMessageId, reasoningState.partIndex);
			textPartCallbacks?.setReasoningState(null);
			// Create a new text part after reasoning for subsequent text
			await textPartCallbacks?.onAfterToolPart();
		}
	};

	// Finalize reasoning when transitioning to non-reasoning events
	if (event.type !== "reasoning" && event.type !== "session_init") {
		await finalizeReasoning();
	}

	switch (event.type) {
		case "text":
			// Accumulate text and push delta to the current text part
			onTextDelta(event.content);
			streamingManager.pushDelta(
				assistantMessageId,
				textPartCallbacks?.getCurrentTextPartIndex() ?? 0,
				event.content,
			);
			break;

		case "reasoning": {
			if (!execContext) break;

			// Accumulate reasoning deltas into a single reasoning part
			let reasoningState = textPartCallbacks?.getReasoningState() ?? null;

			if (!reasoningState) {
				// First reasoning delta - complete current text part and create reasoning part
				await textPartCallbacks?.onBeforeToolPart();

				const partIndex = execContext.nextPartIndex++;
				const part = await createPart({
					messageId: assistantMessageId,
					partIndex,
					type: "reasoning",
					status: "streaming",
					content: "",
				});

				streamingManager.addPart(assistantMessageId, partIndex, {
					type: "reasoning",
					status: "streaming",
				});

				reasoningState = {
					partIndex,
					partId: part.id,
					content: "",
				};
				textPartCallbacks?.setReasoningState(reasoningState);
			}

			// Push delta to the reasoning part
			reasoningState.content += event.content;
			streamingManager.pushDelta(assistantMessageId, reasoningState.partIndex, event.content);
			break;
		}

		case "tool_call": {
			if (!execContext) break;

			// Strip MCP prefix to get the actual tool name for worker check
			const actualToolName = event.toolName.replace(/^mcp__remy-tools__/, "");
			const isWorkerTool = workerToolNames.has(actualToolName);

			if (isWorkerTool) {
				// Worker tools already create their own parts via executeOnWorker
				// Skip creating duplicate tool_call parts, but still break text for interleaving
				console.log(
					`[agent] Skipping harness tool_call part for worker tool: ${event.toolName} (${event.toolCallId})`,
				);
				await textPartCallbacks?.onBeforeToolPart();
				break;
			}

			// Complete current text part before tool parts for interleaving
			await textPartCallbacks?.onBeforeToolPart();

			const partIndex = execContext.nextPartIndex++;

			// Create tool_call part with pending status (will be completed when result arrives)
			const toolCallPart = await createPart({
				messageId: assistantMessageId,
				partIndex,
				type: "tool_call",
				status: "pending",
				toolCallId: event.toolCallId,
				toolName: event.toolName,
				toolArguments: event.arguments,
			});

			// Notify streaming manager - shows as pending with spinner
			streamingManager.addPart(assistantMessageId, partIndex, {
				type: "tool_call",
				status: "pending",
				tool_call_id: event.toolCallId,
				tool_name: event.toolName,
			});

			// Track the part so we can complete it in both SSE and DB when tool_result arrives
			pendingToolCallParts.set(event.toolCallId, { partIndex, partId: toolCallPart.id });

			console.log(
				`[agent] Created pending tool_call part ${partIndex}: ${event.toolName} (${event.toolCallId})`,
			);

			// If this is an AskUserQuestion tool call, set the thread to waiting state
			if (event.toolName === "AskUserQuestion") {
				const db = getDb();
				const args = event.arguments as {
					questions?: Array<{ header: string }>;
				};
				const questionSummary = args.questions
					? `Answer ${args.questions.length} question${args.questions.length > 1 ? "s" : ""}: ${args.questions.map((q) => q.header).join(", ")}`
					: "Please answer the questions";

				await db
					.update(threads)
					.set({
						status: "waiting",
						waiting_reason: questionSummary,
						waiting_type: "question",
						waiting_since: new Date().toISOString(),
						updated_at: new Date().toISOString(),
					})
					.where(eq(threads.id, execContext.threadId));

				console.log(
					`[agent] Set thread ${execContext.threadId} to waiting state for AskUserQuestion`,
				);
			}
			break;
		}

		case "tool_result": {
			if (!execContext) break;

			// Strip MCP prefix to get the actual tool name for worker check
			const actualToolName = event.toolName.replace(/^mcp__remy-tools__/, "");
			const isWorkerTool = workerToolNames.has(actualToolName);

			if (isWorkerTool) {
				// Worker tools already handle results via executeOnWorker polling
				// Skip creating duplicate tool_result parts
				console.log(
					`[agent] Skipping harness tool_result part for worker tool: ${event.toolName} (${event.toolCallId})`,
				);
				// Start a new text part after the worker tool completes
				await textPartCallbacks?.onAfterToolPart();
				break;
			}

			// Complete the matching pending tool_call part in both SSE and DB
			const pendingToolCall = pendingToolCallParts.get(event.toolCallId);
			if (pendingToolCall) {
				streamingManager.completePart(assistantMessageId, pendingToolCall.partIndex);
				await updatePart(pendingToolCall.partId, {
					status: "completed",
					completedAt: new Date(),
				});
				pendingToolCallParts.delete(event.toolCallId);
			}

			const partIndex = execContext.nextPartIndex++;

			// Create tool_result part
			await createPart({
				messageId: assistantMessageId,
				partIndex,
				type: "tool_result",
				status: "completed",
				toolCallId: event.toolCallId,
				toolName: event.toolName,
				toolResult: event.result,
				toolError: event.error,
			});

			// Notify streaming manager
			streamingManager.addPart(assistantMessageId, partIndex, {
				type: "tool_result",
				status: "completed",
				tool_call_id: event.toolCallId,
				tool_name: event.toolName,
			});
			streamingManager.completePart(assistantMessageId, partIndex);

			console.log(
				`[agent] Tool result part ${partIndex}: ${event.toolName} (${event.toolCallId})`,
			);

			// Start a new text part after tool result for interleaving
			await textPartCallbacks?.onAfterToolPart();
			break;
		}

		case "error":
			console.error(`[agent] Harness error event:`, event.error);
			break;

		case "done":
			console.log(`[agent] Harness done: ${event.reason}`);
			break;

		case "session_init":
			console.log(`[agent] Session initialized: ${event.sessionId}`);
			break;

		default:
			console.warn(`[agent] Unknown event type:`, event);
			break;
	}
}

/**
 * Convert MessageWithParts to ConversationMessage for harness
 *
 * Similar to convertToModelMessages but produces the harness-specific format
 */
function convertToConversationMessages(
	messages: MessageWithParts[],
): ConversationMessage[] {
	const result: ConversationMessage[] = [];

	for (const msg of messages) {
		// Skip error messages
		if (msg.status === "error") {
			continue;
		}

		// For messages with parts, reconstruct the content from parts
		if (msg.parts && msg.parts.length > 0) {
			const content: MessageContent[] = [];

			for (const part of msg.parts) {
				if (part.type === "text" && part.content) {
					content.push({ type: "text", text: part.content });
				} else if (part.type === "tool_call") {
					if (!part.tool_call_id || !part.tool_name) continue;

					content.push({
						type: "tool-call",
						toolCallId: part.tool_call_id,
						toolName: part.tool_name,
						input:
							part.tool_arguments && typeof part.tool_arguments === "object"
								? (part.tool_arguments as Record<string, unknown>)
								: {},
					});
				} else if (part.type === "tool_result") {
					if (!part.tool_call_id || !part.tool_name) continue;

					content.push({
						type: "tool-result",
						toolCallId: part.tool_call_id,
						toolName: part.tool_name,
						output: part.tool_result ?? {},
						error: part.tool_error ? String(part.tool_error) : undefined,
					});
				}
			}

			if (content.length > 0) {
				result.push({
					role: msg.role as "user" | "assistant" | "tool",
					content,
					timestamp: msg.created_at,
				});
			}

			continue;
		}

		// For messages without parts (legacy), use content directly
		if (msg.content) {
			result.push({
				role: msg.role as "user" | "assistant" | "tool",
				content: msg.content,
				timestamp: msg.created_at,
			});
		}
	}

	return result;
}

/**
 * Convert MessageWithParts to ModelMessage for AI SDK
 *
 * Handles the Anthropic constraint that tool_use (tool calls) in an assistant message
 * must be followed by tool_result blocks in a separate "tool" role message.
 *
 * If an assistant message contains both tool_calls and tool_results (which happens
 * when we store everything in one DB message), we split it into:
 * 1. Assistant message with text + tool_calls
 * 2. Tool message (role="tool") with tool_results
 *
 * Filters out:
 * - Error messages (incomplete/failed streaming)
 * - Messages that result in empty content arrays
 */
function convertToModelMessages(messages: MessageWithParts[]): ModelMessage[] {
	console.log(`[agent] Converting ${messages.length} messages to model format`);

	const result: ModelMessage[] = [];

	for (const msg of messages) {
		// Skip error messages
		if (msg.status === "error") {
			continue;
		}

		// For messages with parts, reconstruct the content from parts
		if (msg.parts && msg.parts.length > 0) {
			// Separate parts into different categories
			const textParts: Array<{ type: "text"; text: string }> = [];
			const toolCallParts: Array<{
				type: "tool-call";
				toolCallId: string;
				toolName: string;
				input: unknown;
			}> = [];
			const toolResultParts: Array<{
				type: "tool-result";
				toolCallId: string;
				toolName: string;
				output: { type: "json"; value: unknown };
			}> = [];

			for (const part of msg.parts) {
				if (part.type === "text" && part.content) {
					textParts.push({ type: "text", text: part.content });
				} else if (part.type === "tool_call") {
					// Skip tool_call parts with missing required fields
					if (!part.tool_call_id || !part.tool_name) {
						console.warn(
							`[agent] Skipping tool_call part with missing fields: ${part.id}`,
						);
						continue;
					}
					// AI SDK uses 'input' not 'args' for tool call arguments
					const input =
						part.tool_arguments && typeof part.tool_arguments === "object"
							? part.tool_arguments
							: {};
					toolCallParts.push({
						type: "tool-call",
						toolCallId: part.tool_call_id,
						toolName: part.tool_name,
						input,
					});
				} else if (part.type === "tool_result") {
					// Skip tool_result parts with missing required fields
					if (!part.tool_call_id || !part.tool_name) {
						console.warn(
							`[agent] Skipping tool_result part with missing fields: ${part.id}`,
						);
						continue;
					}
					// AI SDK expects ToolResultOutput which is a discriminated union:
					// { type: 'text', value: string } | { type: 'json', value: JSONValue }
					toolResultParts.push({
						type: "tool-result",
						toolCallId: part.tool_call_id,
						toolName: part.tool_name,
						output: {
							type: "json" as const,
							value: part.tool_result ?? {},
						},
					});
				}
			}

			// For assistant messages with tool calls, we need to handle specially
			if (msg.role === "assistant") {
				// Build assistant message content (text + tool calls, NO tool results)
				const assistantContent = [...textParts, ...toolCallParts];

				if (assistantContent.length > 0) {
					console.log(
						`[agent] Assistant message ${msg.id}: ${assistantContent.length} parts`,
						assistantContent.map((c) => c.type),
					);
					result.push({
						role: "assistant",
						content: assistantContent,
					} as ModelMessage);
				}

				// If there are tool results, add them as a separate "tool" role message
				// This is required by Anthropic's API
				if (toolResultParts.length > 0) {
					console.log(
						`[agent] Tool results for message ${msg.id}: ${toolResultParts.length} results`,
					);
					result.push({
						role: "tool",
						content: toolResultParts,
					} as ModelMessage);
				}
			} else {
				// For user messages, just include all content (typically just text)
				const content = [...textParts];

				if (content.length > 0) {
					console.log(
						`[agent] User message ${msg.id}: ${content.length} parts`,
						content.map((c) => c.type),
					);
					result.push({
						role: msg.role,
						content,
					} as ModelMessage);
				}
			}

			continue;
		}

		// For messages without parts (legacy), skip if content is empty
		if (!msg.content) {
			continue;
		}

		result.push({
			role: msg.role,
			content: msg.content,
		} as ModelMessage);
	}

	console.log(`[agent] Converted to ${result.length} model messages`);
	return result;
}
