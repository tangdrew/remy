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
Be concise but thorough in your responses.`;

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

	// Add plan step tracking tool
	const planStepTool = createPlanStepTool(threadId);
	const allTools = { ...workerTools, ...planStepTool };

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
				// Note: tool_call parts are created by executeOnWorker in the executor
				// We just log here for debugging
				if (toolCalls && toolCalls.length > 0) {
					for (const tc of toolCalls) {
						console.log(
							`[agent] Tool call completed: ${tc.toolName} (${tc.toolCallId})`,
						);
					}
				}

				// Handle tool results - create tool_result parts
				if (toolResults && toolResults.length > 0) {
					const execContext = getToolExecutionContext();
					for (const tr of toolResults) {
						// Get next part index from context
						const partIndex = execContext ? execContext.nextPartIndex++ : 0;

						// Create tool_result part in database
						await createPart({
							messageId: assistantMessageId,
							partIndex,
							type: "tool_result",
							status: "completed",
							toolCallId: tr.toolCallId,
							toolResult: "output" in tr ? tr.output : undefined,
							toolError: "error" in tr && tr.error ? tr.error : undefined,
						});

						// Notify streaming manager
						streamingManager.addPart(assistantMessageId, partIndex, {
							type: "tool_result",
							status: "completed",
							tool_call_id: tr.toolCallId,
						});
						streamingManager.completePart(assistantMessageId, partIndex);

						console.log(
							`[agent] Tool result part ${partIndex}: ${tr.toolCallId}`,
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
 * Filters out:
 * - Error messages (incomplete/failed streaming)
 * - Messages that result in empty content arrays
 */
function convertToModelMessages(messages: MessageWithParts[]): ModelMessage[] {
	return messages
		.filter((msg) => msg.status !== "error")
		.map((msg): ModelMessage | null => {
			// For messages with parts, reconstruct the content from parts
			if (msg.parts && msg.parts.length > 0) {
				// Build content from parts
				const content: Array<{
					type: string;
					text?: string;
					[key: string]: unknown;
				}> = [];

				for (const part of msg.parts) {
					if (part.type === "text" && part.content) {
						content.push({ type: "text", text: part.content });
					} else if (part.type === "tool_call") {
						// Skip tool_call parts with missing required fields
						if (!part.tool_call_id || !part.tool_name) {
							console.warn(
								`[agent] Skipping tool_call part with missing fields: ${part.id}`,
							);
							continue;
						}
						// Ensure args is always an object (API requires non-null input)
						const args =
							part.tool_arguments && typeof part.tool_arguments === "object"
								? part.tool_arguments
								: {};
						content.push({
							type: "tool-call",
							toolCallId: part.tool_call_id,
							toolName: part.tool_name,
							args,
						});
					} else if (part.type === "tool_result") {
						// Skip tool_result parts with missing required fields
						if (!part.tool_call_id || !part.tool_name) {
							console.warn(
								`[agent] Skipping tool_result part with missing fields: ${part.id}`,
							);
							continue;
						}
						content.push({
							type: "tool-result",
							toolCallId: part.tool_call_id,
							toolName: part.tool_name,
							result: part.tool_result,
							isError: !!part.tool_error,
						});
					}
				}

				// Skip messages with empty content arrays (e.g., streaming messages with no content yet)
				if (content.length === 0) {
					return null;
				}

				return {
					role: msg.role,
					content,
				} as ModelMessage;
			}

			// For messages without parts (legacy), skip if content is empty
			if (!msg.content) {
				return null;
			}

			return {
				role: msg.role,
				content: msg.content,
			} as ModelMessage;
		})
		.filter((msg): msg is ModelMessage => msg !== null);
}
