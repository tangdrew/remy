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
import { createPart, updatePart } from "@/db/queries/message-parts";
import {
	getThreadMessagesWithParts,
	type MessageWithParts,
	updateMessage,
} from "@/db/queries/messages";
import {
	clearToolExecutionContext,
	getToolExecutionContext,
	setToolExecutionContext,
} from "@/mcp/executor";
import { streamingManager } from "@/streaming/manager";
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
		maxSteps: config?.maxSteps ?? 20,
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

				// Create tool_call parts for built-in tools (non-worker tools)
				// Worker tools create their own parts via executeOnWorker
				if (toolCalls && toolCalls.length > 0) {
					for (const tc of toolCalls) {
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
								toolArguments: "input" in tc ? tc.input : undefined,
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

						// Create tool_result part in database with toolName
						// AI SDK uses 'output' for the result value
						await createPart({
							messageId: assistantMessageId,
							partIndex,
							type: "tool_result",
							status: "completed",
							toolCallId: tr.toolCallId,
							toolName: tr.toolName,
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
	console.log(
		`[agent] Converting ${messages.length} messages to model format`,
	);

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
