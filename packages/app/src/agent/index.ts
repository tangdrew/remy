/**
 * Agent Runner - Main agent execution with Pi runtime
 *
 * Handles:
 * - Creating agent configurations
 * - Running agent with Pi (LLM calls, tool execution, streaming)
 * - Managing streaming state and database updates via Zero
 * - Event translation from Pi to Zero persistence + SSE
 */

import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { createPart, updatePart } from "@/db/queries/message-parts";
import {
	getThreadMessagesWithParts,
	updateMessage,
} from "@/db/queries/messages";
import { threads } from "@/db/schema";
import { streamingManager } from "@/streaming/manager";
import {
	createPiSession,
	piEventStream,
	injectConversationHistory,
	type InjectHistoryOptions,
} from "@/pi";
import { buildToolsForSession, filterToolsForThread } from "@/pi/tool-runtime";
import { syncToolCatalog } from "@/services/tool-catalog";
import { sendPushNotification } from "@/services/push-notifications";
import type { AgentEvent, ReasoningState } from "./types";
import type { PiToolDefinition } from "./worker-tools";
import { createPlanTools } from "./plan-tracker";
import { createThreadControlTools } from "./thread-control";
import { createHabitCheckInTools } from "./habit-checkin-tool";
import { createExtensionTool } from "./extension-tool";
import { runRegistry } from "./run-registry";
import { AgentRun } from "./agent-run";

/**
 * Agent configuration
 */
export interface AgentConfig {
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
 */
export function createAgent(config?: {
	maxSteps?: number;
	systemPrompt?: string;
}): AgentConfig {
	return {
		maxSteps: config?.maxSteps ?? 100,
		systemPrompt: config?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
	};
}

/**
 * Check if an error message indicates the context/prompt is too long
 */
function isContextTooLongError(errorMsg: string): boolean {
	const lower = errorMsg.toLowerCase();
	return (
		lower.includes("prompt is too long") ||
		lower.includes("context_length_exceeded") ||
		lower.includes("maximum context length") ||
		lower.includes("token limit")
	);
}

/**
 * Run agent with Pi runtime
 *
 * This function:
 * 1. Creates a Pi session with custom tools
 * 2. Subscribes to Pi events and translates them to Zero mutations + SSE
 * 3. Sends the user prompt
 * 4. Waits for completion
 * 5. Finalizes the message
 *
 * If the prompt exceeds the model's context limit, retries once with
 * compacted history (aggressively truncated tool results + fewer messages).
 */
export async function runAgent(
	threadId: string,
	assistantMessageId: string,
	_workerTools?: PiToolDefinition[],
	systemPrompt?: string,
	signal?: AbortSignal,
): Promise<void> {
	console.log(
		`[agent] Starting Pi agent for message ${assistantMessageId} in thread ${threadId}`,
	);

	// Create per-run isolated state
	const run = new AgentRun({
		threadId,
		messageId: assistantMessageId,
		initialPartIndex: 1, // part 0 is the initial text part
	});

	// Build core tools (plan read/update, thread control, habit checkin, extension)
	const planTools = createPlanTools(threadId);
	const threadControlTools = createThreadControlTools(threadId);
	const habitCheckInTools = createHabitCheckInTools(threadId);
	const extensionTools = createExtensionTool();
	const coreTools: PiToolDefinition[] = [
		...planTools,
		...threadControlTools,
		...habitCheckInTools,
		...extensionTools,
	];

	// Build all tools via the tool runtime service (worker proxy + core, all permission-gated)
	const { tools: allTools, workerToolNames } = await buildToolsForSession(run, coreTools);

	// Filter to active tools for this thread (removes disabled tools)
	const activeTools = await filterToolsForThread(threadId, allTools);

	// Sync tool catalog in background (don't block session startup)
	syncToolCatalog().catch((err) => {
		console.error("[agent] Tool catalog sync failed:", err);
	});

	console.log(
		`[agent] Tools: ${activeTools.length} active (${workerToolNames.size} worker + ${coreTools.length} core)`,
	);

	// Get conversation history
	let messages = await getThreadMessagesWithParts(threadId);

	// Get the last user message as prompt
	const lastUserMessage = messages.filter((m) => m.role === "user").pop();
	let userPrompt = lastUserMessage?.content || "";
	if (!userPrompt && lastUserMessage?.parts) {
		const textPart = lastUserMessage.parts.find((p) => p.type === "text");
		userPrompt = textPart?.content || "";
	}

	if (!userPrompt) {
		console.error(`[agent] No user prompt found for thread ${threadId}`);
		throw new Error("No user prompt found");
	}

	console.log(`[agent] User prompt: ${userPrompt.substring(0, 100)}...`);

	// System prompt (conversation history injected via agent.appendMessage below)
	const fullSystemPrompt = systemPrompt || DEFAULT_SYSTEM_PROMPT;

	// Track current text part for interleaving text and tool calls
	let currentTextContent = "";
	let currentTextPartId: string | null = null;
	let currentTextPartIndex = 0;
	let currentReasoningState: ReasoningState | null = null;
	let agentError: string | null = null;

	/**
	 * Execute a single session attempt (create session, inject history, prompt, process events).
	 * Returns normally on success; sets agentError on streaming errors.
	 */
	const executeSession = async (
		historyMessages: typeof messages,
		historyOptions?: InjectHistoryOptions,
	) => {
		// Create Pi session with filtered active tools
		const session = await createPiSession(activeTools, fullSystemPrompt);

		// Inject conversation history into the agent's internal message state
		const historyCount = injectConversationHistory(
			session.agent,
			historyMessages,
			historyOptions,
		);
		if (historyCount > 0) {
			console.log(
				`[agent] Injected ${historyCount} history messages into agent${historyOptions?.compact ? " (compact)" : ""}`,
			);
		}

		// Start prompt execution (don't await - process events as they come)
		const promptPromise = session.prompt(userPrompt);

		// Process events from Pi
		for await (const event of piEventStream(session, promptPromise, signal)) {
			if (signal?.aborted) {
				console.log(`[agent] Run aborted for message ${assistantMessageId}`);
				break;
			}
			// Capture error events so we can fail the message properly
			if (event.type === "error") {
				agentError = event.error;
			}
			await handleAgentEvent(
				run,
				event,
				(delta) => {
					currentTextContent += delta;
				},
				workerToolNames,
				{
					getCurrentTextPartIndex: () => currentTextPartIndex,
					onBeforeToolPart: async () => {
						if (currentTextPartId && currentTextContent) {
							await updatePart(currentTextPartId, {
								content: currentTextContent,
								status: "completed",
							});
							streamingManager.completePart(
								assistantMessageId,
								currentTextPartIndex,
							);
						} else if (currentTextPartId && !currentTextContent) {
							await updatePart(currentTextPartId, {
								status: "completed",
							});
							streamingManager.completePart(
								assistantMessageId,
								currentTextPartIndex,
							);
						}
					},
					onAfterToolPart: async () => {
						currentTextPartIndex = run.getNextPartIndex();
						currentTextContent = "";
						const newTextPart = await createPart({
							messageId: assistantMessageId,
							partIndex: currentTextPartIndex,
							type: "text",
							status: "streaming",
							content: "",
						});
						currentTextPartId = newTextPart.id;
						streamingManager.addPart(
							assistantMessageId,
							currentTextPartIndex,
							{
								type: "text",
								status: "streaming",
							},
						);
					},
					getReasoningState: () => currentReasoningState,
					setReasoningState: (state) => {
						currentReasoningState = state;
					},
				},
			);
		}
	};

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

		// First attempt: normal history injection
		await executeSession(messages);

		// Handle abort: finalize state and return early
		if (signal?.aborted) {
			// Finalize in-progress reasoning part if any
			const abortReasoningState = currentReasoningState as ReasoningState | null;
			if (abortReasoningState) {
				await updatePart(abortReasoningState.partId, {
					content: abortReasoningState.content,
					status: "completed",
				});
				streamingManager.completePart(
					assistantMessageId,
					abortReasoningState.partIndex,
				);
				currentReasoningState = null;
			}

			// Save accumulated text content to current text part
			if (currentTextPartId) {
				await updatePart(currentTextPartId, {
					content: currentTextContent,
					status: "completed",
				});
				streamingManager.completePart(assistantMessageId, currentTextPartIndex);
			}

			// Mark message status as "interrupted"
			await updateMessage(assistantMessageId, { status: "interrupted" });
			streamingManager.completeStream(assistantMessageId);

			console.log(
				`[agent] Run interrupted for message ${assistantMessageId}`,
			);

			// Schedule cleanup
			streamingManager.cleanup(assistantMessageId);

			// Try to abort the Pi session for clean shutdown
			try {
				// session.abort is not guaranteed to exist, so we just let it go
			} catch {
				// Ignore abort errors
			}

			return;
		}

		// Check if we got a context-too-long error — retry with compacted history
		if (agentError && isContextTooLongError(agentError) && !signal?.aborted) {
			console.warn(
				`[agent] Context too long error detected, retrying with compacted history: ${agentError}`,
			);

			// Complete the current text part with whatever content we have
			if (currentTextPartId) {
				await updatePart(currentTextPartId, {
					content: currentTextContent,
					status: "completed",
				});
				streamingManager.completePart(assistantMessageId, currentTextPartIndex);
			}

			// Finalize any in-progress reasoning part before retry
			const preRetryReasoningState = currentReasoningState as ReasoningState | null;
			if (preRetryReasoningState) {
				await updatePart(preRetryReasoningState.partId, {
					content: preRetryReasoningState.content,
					status: "completed",
				});
				streamingManager.completePart(
					assistantMessageId,
					preRetryReasoningState.partIndex,
				);
				currentReasoningState = null;
			}

			// Reset for retry: create a new text part for the continuation
			agentError = null;
			currentTextPartIndex = run.getNextPartIndex();
			currentTextContent = "";
			const retryTextPart = await createPart({
				messageId: assistantMessageId,
				partIndex: currentTextPartIndex,
				type: "text",
				status: "streaming",
				content: "",
			});
			currentTextPartId = retryTextPart.id;
			streamingManager.addPart(assistantMessageId, currentTextPartIndex, {
				type: "text",
				status: "streaming",
			});

			// Re-fetch messages (may include parts from the failed attempt)
			messages = await getThreadMessagesWithParts(threadId);

			// Retry with compact mode
			await executeSession(messages, { compact: true });
		}

		// Finalize any in-progress reasoning part
		// Type assertion needed because TypeScript can't track mutations inside closures
		const finalReasoningState = currentReasoningState as ReasoningState | null;
		if (finalReasoningState) {
			await updatePart(finalReasoningState.partId, {
				content: finalReasoningState.content,
				status: "completed",
			});
			streamingManager.completePart(
				assistantMessageId,
				finalReasoningState.partIndex,
			);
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

		// If an error was received during streaming, fail the message
		if (agentError) {
			throw new Error(agentError);
		}

		// Update message status to completed
		await updateMessage(assistantMessageId, { status: "completed" });
		streamingManager.completeStream(assistantMessageId);

		console.log(
			`[agent] Pi agent completed for message ${assistantMessageId}`,
		);

		// Send push notification on completion
		sendPushNotification({
			title: "Agent completed",
			body: currentTextContent.slice(0, 120) || "Task finished",
			url: `/chat/${threadId}`,
			tag: `agent-${threadId}`,
		}).catch(console.error);

		// Schedule cleanup
		streamingManager.cleanup(assistantMessageId);
	} catch (error) {
		const errorMessage =
			error instanceof Error ? error.message : "Unknown error";
		console.error(
			`[agent] Pi agent error for message ${assistantMessageId}:`,
			errorMessage,
		);

		await updateMessage(assistantMessageId, {
			status: "error",
			error: errorMessage,
		});

		streamingManager.errorStream(assistantMessageId, errorMessage);

		// Send push notification on error
		sendPushNotification({
			title: "Agent error",
			body: errorMessage.slice(0, 120),
			url: `/chat/${threadId}`,
			tag: `agent-${threadId}`,
		}).catch(console.error);

		throw error;
	} finally {
		runRegistry.unregister(threadId, assistantMessageId);
	}
}

/**
 * Text part interleaving callbacks for handleAgentEvent
 */
interface TextPartCallbacks {
	getCurrentTextPartIndex: () => number;
	onBeforeToolPart: () => Promise<void>;
	onAfterToolPart: () => Promise<void>;
	getReasoningState: () => ReasoningState | null;
	setReasoningState: (state: ReasoningState | null) => void;
}

/**
 * Handle agent events from Pi
 *
 * Persists events to Zero and broadcasts via streamingManager.
 * Skips creating tool_call/tool_result parts for worker tools since
 * the worker system (executeOnWorker) already creates those parts.
 */
async function handleAgentEvent(
	run: AgentRun,
	event: AgentEvent,
	onTextDelta: (delta: string) => void,
	workerToolNames: Set<string> = new Set(),
	textPartCallbacks?: TextPartCallbacks,
): Promise<void> {
	// Finalize any in-progress reasoning part when transitioning
	const finalizeReasoning = async () => {
		const reasoningState = textPartCallbacks?.getReasoningState();
		if (reasoningState) {
			await updatePart(reasoningState.partId, {
				content: reasoningState.content,
				status: "completed",
			});
			streamingManager.completePart(
				run.messageId,
				reasoningState.partIndex,
			);
			textPartCallbacks?.setReasoningState(null);
			await textPartCallbacks?.onAfterToolPart();
		}
	};

	if (event.type !== "reasoning") {
		await finalizeReasoning();
	}

	switch (event.type) {
		case "text":
			onTextDelta(event.content);
			streamingManager.pushDelta(
				run.messageId,
				textPartCallbacks?.getCurrentTextPartIndex() ?? 0,
				event.content,
			);
			break;

		case "reasoning": {
			let reasoningState = textPartCallbacks?.getReasoningState() ?? null;

			if (!reasoningState) {
				await textPartCallbacks?.onBeforeToolPart();

				const partIndex = run.getNextPartIndex();
				const part = await createPart({
					messageId: run.messageId,
					partIndex,
					type: "reasoning",
					status: "streaming",
					content: "",
				});

				streamingManager.addPart(run.messageId, partIndex, {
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

			reasoningState.content += event.content;
			streamingManager.pushDelta(
				run.messageId,
				reasoningState.partIndex,
				event.content,
			);
			break;
		}

		case "tool_call": {
			const isWorkerTool = workerToolNames.has(event.toolName);

			if (isWorkerTool) {
				console.log(
					`[agent] Skipping tool_call part for worker tool: ${event.toolName} (${event.toolCallId})`,
				);
				await textPartCallbacks?.onBeforeToolPart();
				break;
			}

			await textPartCallbacks?.onBeforeToolPart();

			const partIndex = run.getNextPartIndex();

			const toolCallPart = await createPart({
				messageId: run.messageId,
				partIndex,
				type: "tool_call",
				status: "pending",
				toolCallId: event.toolCallId,
				toolName: event.toolName,
				toolArguments: event.arguments,
			});

			streamingManager.addPart(run.messageId, partIndex, {
				type: "tool_call",
				status: "pending",
				tool_call_id: event.toolCallId,
				tool_name: event.toolName,
			});

			run.pendingToolCallParts.set(event.toolCallId, {
				partIndex,
				partId: toolCallPart.id,
			});

			console.log(
				`[agent] Created pending tool_call part ${partIndex}: ${event.toolName} (${event.toolCallId})`,
			);

			// Handle AskUserQuestion tool call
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
					.where(eq(threads.id, run.threadId));

				console.log(
					`[agent] Set thread ${run.threadId} to waiting state for AskUserQuestion`,
				);
			}
			break;
		}

		case "tool_result": {
			const isWorkerTool = workerToolNames.has(event.toolName);

			if (isWorkerTool) {
				console.log(
					`[agent] Skipping tool_result part for worker tool: ${event.toolName} (${event.toolCallId})`,
				);
				await textPartCallbacks?.onAfterToolPart();
				break;
			}

			// Complete the matching pending tool_call part
			const pendingToolCall = run.pendingToolCallParts.get(event.toolCallId);
			if (pendingToolCall) {
				streamingManager.completePart(
					run.messageId,
					pendingToolCall.partIndex,
				);
				await updatePart(pendingToolCall.partId, {
					status: "completed",
					completedAt: new Date(),
				});
				run.pendingToolCallParts.delete(event.toolCallId);
			}

			const partIndex = run.getNextPartIndex();

			await createPart({
				messageId: run.messageId,
				partIndex,
				type: "tool_result",
				status: "completed",
				toolCallId: event.toolCallId,
				toolName: event.toolName,
				toolResult: event.result,
				toolError: event.error,
			});

			streamingManager.addPart(run.messageId, partIndex, {
				type: "tool_result",
				status: "completed",
				tool_call_id: event.toolCallId,
				tool_name: event.toolName,
			});
			streamingManager.completePart(run.messageId, partIndex);

			console.log(
				`[agent] Tool result part ${partIndex}: ${event.toolName} (${event.toolCallId})`,
			);

			await textPartCallbacks?.onAfterToolPart();
			break;
		}

		case "error":
			console.error(`[agent] Agent error event:`, event.error);
			break;

		case "done":
			console.log(`[agent] Agent done: ${event.reason}`);
			break;

		default:
			console.warn(`[agent] Unknown event type:`, event);
			break;
	}
}
