/**
 * Vercel AI SDK Harness Implementation
 *
 * Wraps the Vercel AI SDK's streamText() to provide the unified AgentHarness interface.
 * Handles:
 * - Converting HarnessToolDefinition to Vercel AI SDK Tool format
 * - Streaming events (text deltas, tool calls, tool results)
 * - Tool approval flow via onToolCall hook
 * - Multi-turn conversation history
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import type { ModelMessage, Tool } from "ai";
import { stepCountIs, streamText } from "ai";
import type {
	AgentEvent,
	AgentHarness,
	AgentRunParams,
	ConversationMessage,
	HarnessCapabilities,
	MessageContent,
	ToolCall,
	ToolCallDecision,
} from "./types";
import { jsonSchemaToZod } from "./utils/schema";

/**
 * VercelHarness - Implements AgentHarness using Vercel AI SDK
 */
export class VercelHarness implements AgentHarness {
	private modelId: string;
	private apiKey?: string;

	constructor(options?: { modelId?: string; apiKey?: string }) {
		this.modelId = options?.modelId || "claude-sonnet-4-20250514";
		this.apiKey = options?.apiKey || process.env.ANTHROPIC_API_KEY;
	}

	/**
	 * Run the agent with streaming support
	 */
	async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
		const {
			prompt,
			systemPrompt,
			messages = [],
			tools,
			maxSteps = 20,
			onToolCall,
			onEvent,
		} = params;

		// Create Anthropic model
		const anthropic = createAnthropic({
			apiKey: this.apiKey,
		});
		const model = anthropic(this.modelId);

		// Convert tools to Vercel AI SDK format
		const vercelTools = this.convertTools(tools, onToolCall);

		// Convert conversation history to Vercel AI SDK format
		const modelMessages = this.convertMessages(messages, prompt);

		try {
			// Use streamText from AI SDK
			const result = streamText({
				model,
				system: systemPrompt,
				messages: modelMessages,
				tools: vercelTools,
				stopWhen: stepCountIs(maxSteps),
			});

			// Track tool calls for approval flow
			const pendingToolCalls = new Map<string, ToolCall>();

			// Stream events from fullStream
			for await (const chunk of result.fullStream) {
				const timestamp = new Date();
				let event: AgentEvent | null = null;

				switch (chunk.type) {
					case "text-delta":
						event = {
							type: "text",
							content: chunk.text,
							timestamp,
						};
						break;

					case "tool-call": {
						// AI SDK uses 'input' not 'args'
						const args =
							"input" in chunk ? (chunk.input as Record<string, unknown>) : {};

						// Store tool call for later result matching
						pendingToolCalls.set(chunk.toolCallId, {
							id: chunk.toolCallId,
							toolName: chunk.toolName,
							arguments: args,
							timestamp,
						});

						event = {
							type: "tool_call",
							toolCallId: chunk.toolCallId,
							toolName: chunk.toolName,
							arguments: args,
							timestamp,
						};
						break;
					}

					case "tool-result": {
						// AI SDK uses 'output' not 'result'
						const result = "output" in chunk ? chunk.output : undefined;

						event = {
							type: "tool_result",
							toolCallId: chunk.toolCallId,
							toolName: chunk.toolName,
							result,
							timestamp,
						};
						break;
					}

					case "error": {
						const errorMsg =
							typeof chunk.error === "object" &&
							chunk.error &&
							"message" in chunk.error
								? (chunk.error as Error).message
								: "Unknown error";

						event = {
							type: "error",
							error: errorMsg,
							details: chunk.error,
							timestamp,
						};
						break;
					}

					case "finish": {
						// Determine finish reason
						let reason: "stop" | "max_steps" | "tool_exit" | "error" = "stop";

						if (chunk.finishReason === "length") {
							reason = "max_steps";
						} else if (chunk.finishReason === "stop") {
							reason = "stop";
						} else if (chunk.finishReason === "error") {
							reason = "error";
						} else if (chunk.finishReason === "tool-calls") {
							reason = "stop"; // tool-calls is just a step, not a final stop
						}

						event = {
							type: "done",
							reason,
							timestamp,
						};
						break;
					}

					// Ignore other chunk types (step-start, step-finish, etc.)
					default:
						break;
				}

				// Yield event and call onEvent hook if provided
				if (event) {
					yield event;
					if (onEvent) {
						await onEvent(event);
					}
				}
			}
		} catch (error) {
			const timestamp = new Date();
			const errorEvent: AgentEvent = {
				type: "error",
				error: error instanceof Error ? error.message : "Unknown error",
				details: error,
				timestamp,
			};

			yield errorEvent;
			if (onEvent) {
				await onEvent(errorEvent);
			}

			// Always yield done event at the end
			yield {
				type: "done",
				reason: "error",
				timestamp: new Date(),
			};
		}
	}

	/**
	 * Get harness capabilities
	 */
	getCapabilities(): HarnessCapabilities {
		return {
			streaming: true,
			toolApproval: true,
			conversationHistory: true,
			sessions: false,
		};
	}

	/**
	 * Convert HarnessToolDefinition to Vercel AI SDK Tool format
	 */
	private convertTools(
		tools: Record<string, AgentRunParams["tools"][string]>,
		onToolCall?: (call: ToolCall) => Promise<ToolCallDecision>,
	): Record<string, Tool> {
		const vercelTools: Record<string, Tool> = {};

		for (const [name, toolDef] of Object.entries(tools)) {
			// Convert JSON Schema to Zod schema
			const inputSchema = jsonSchemaToZod(toolDef.parameters);

			vercelTools[name] = {
				description: toolDef.description,
				inputSchema,
				execute: async (args: Record<string, unknown>) => {
					// If onToolCall hook is provided, check for approval
					if (onToolCall) {
						const toolCall: ToolCall = {
							id: `${name}-${Date.now()}`, // Generate temporary ID
							toolName: name,
							arguments: args,
							timestamp: new Date(),
						};

						const decision = await onToolCall(toolCall);

						if (!decision.approved) {
							throw new Error(
								decision.reason || `Tool call ${name} was not approved`,
							);
						}
					}

					// Execute the tool
					return await toolDef.execute(args);
				},
			};
		}

		return vercelTools;
	}

	/**
	 * Convert conversation messages to Vercel AI SDK format
	 */
	private convertMessages(
		messages: ConversationMessage[],
		prompt: string,
	): ModelMessage[] {
		const converted: ModelMessage[] = [];

		// Add conversation history
		for (const msg of messages) {
			if (typeof msg.content === "string") {
				converted.push({
					role: msg.role,
					content: msg.content,
				} as ModelMessage);
			} else {
				// Handle multi-part messages
				const parts = msg.content.map((part: MessageContent) => {
					if (part.type === "text") {
						return { type: "text" as const, text: part.text };
					}
					if (part.type === "tool-call") {
						return {
							type: "tool-call" as const,
							toolCallId: part.toolCallId,
							toolName: part.toolName,
							args: part.input,
						};
					}
					if (part.type === "tool-result") {
						return {
							type: "tool-result" as const,
							toolCallId: part.toolCallId,
							toolName: part.toolName,
							result: part.output,
						};
					}
					throw new Error(`Unknown message part type: ${(part as any).type}`);
				});

				converted.push({
					role: msg.role,
					content: parts,
				} as ModelMessage);
			}
		}

		// Add current user prompt
		converted.push({
			role: "user",
			content: prompt,
		});

		return converted;
	}
}
