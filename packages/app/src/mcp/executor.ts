/**
 * MCP Tool Executor - Routes MCP tool calls to workers
 *
 * Handles:
 * - Creating pending tool_call message parts for workers to find
 * - Polling the database for results (workers update via submit-result API)
 * - Context management for tool execution within agent runs
 *
 * Architecture:
 * 1. Agent calls executeOnWorker with tool info and current message context
 * 2. Executor creates a pending message_part with type='tool_call'
 * 3. Worker polls /api/workers/:id/poll-tasks, finds the pending part
 * 4. Worker executes and submits result via /api/workers/:id/submit-result
 * 5. Executor polls the database until the part is completed/errored
 * 6. Returns the result to the AI SDK
 */

import { generateToolCallId } from "@remy/core";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { createPart } from "@/db/queries/message-parts";
import { messageParts } from "@/db/schema";
import { streamingManager } from "@/streaming/manager";

/**
 * Part status values for message parts
 */
type PartStatus = "pending" | "streaming" | "completed" | "error";

// Simple ID generation for parts (not using core's generateId as it doesn't have part_ prefix)
function generatePartId(): string {
	return `part_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Tool execution context - stores the current message context for tool execution
 * This is set by the agent before calling streamText and used by executeOnWorker
 */
interface ToolExecutionContext {
	messageId: string;
	threadId: string;
	/** Part index counter - incremented for each tool call */
	nextPartIndex: number;
}

/**
 * Tool result event (matches @remy/core/protocol/worker)
 */
interface ToolResultEvent {
	type: "tool.result";
	callId: string;
	result?: unknown;
	error?: { message: string };
}

let currentContext: ToolExecutionContext | null = null;

/**
 * Set the tool execution context before running the agent
 * This must be called before streamText to enable tool execution
 */
export function setToolExecutionContext(context: ToolExecutionContext): void {
	currentContext = context;
}

/**
 * Get the current tool execution context
 */
export function getToolExecutionContext(): ToolExecutionContext | null {
	return currentContext;
}

/**
 * Clear the tool execution context after agent run completes
 */
export function clearToolExecutionContext(): void {
	currentContext = null;
}

/**
 * Increment and get the next part index
 */
export function getNextPartIndex(): number {
	if (!currentContext) {
		throw new Error("No tool execution context set");
	}
	return currentContext.nextPartIndex++;
}

/**
 * Execute a tool call on a worker
 *
 * Creates a pending message_part in the database, then polls until the worker
 * completes it. Workers find pending parts via poll-tasks and update them via
 * submit-result.
 *
 * @param workerId - Worker ID to execute on
 * @param toolName - Name of the tool (without remy:workerId: prefix)
 * @param args - Tool arguments
 * @param timeoutMs - Timeout in milliseconds (default: 30000)
 * @param toolCallId - AI SDK's tool call ID (used for tracking)
 * @returns Promise resolving to tool result
 */
export async function executeOnWorker(
	workerId: string,
	toolName: string,
	args: unknown,
	timeoutMs = 30000,
	toolCallId?: string,
): Promise<ToolResultEvent> {
	const context = currentContext;

	if (!context) {
		console.error(
			"[executor] No tool execution context set - cannot execute tool",
		);
		return {
			type: "tool.result",
			callId: toolCallId || generateToolCallId(),
			error: { message: "No tool execution context set" },
		};
	}

	const partId = generatePartId();
	const callId = toolCallId || generateToolCallId();
	const partIndex = getNextPartIndex();

	console.log(
		`[executor] Creating pending tool call: ${toolName} (part: ${partId}, call: ${callId})`,
	);

	try {
		// Create a pending message_part for the worker to find
		// Ensure args is always an object (API requires non-null input)
		const toolArgs: Record<string, unknown> =
			args && typeof args === "object" ? (args as Record<string, unknown>) : {};

		if (toolName === "thread_request_user_input" && !toolArgs.threadId) {
			toolArgs.threadId = context.threadId;
		}
		await createPart({
			id: partId,
			messageId: context.messageId,
			partIndex,
			type: "tool_call",
			status: "pending",
			toolCallId: callId,
			toolName,
			toolArguments: toolArgs,
			workerId, // Pre-assign to specific worker
		});

		// Emit SSE event so the tool call appears immediately in the streaming UI
		streamingManager.addPart(context.messageId, partIndex, {
			type: "tool_call",
			status: "pending",
			tool_call_id: callId,
			tool_name: toolName,
			tool_arguments: toolArgs,
		});

		console.log(
			`[executor] Created pending part ${partId} for tool ${toolName}, polling for completion...`,
		);

		// Poll the database for completion
		const POLL_INTERVAL_MS = 100; // Check every 100ms
		const startTime = Date.now();
		const db = getDb();

		while (Date.now() - startTime < timeoutMs) {
			// Check the part status
			const [part] = await db
				.select()
				.from(messageParts)
				.where(eq(messageParts.id, partId))
				.limit(1);

			if (!part) {
				// Part was deleted - unusual but handle it
				return {
					type: "tool.result",
					callId,
					error: { message: "Tool call part was deleted" },
				};
			}

			const status = part.status as PartStatus;

			if (status === "completed") {
				console.log(`[executor] Tool ${toolName} completed successfully`);
				// Update SSE part with result data and mark complete
				streamingManager.updatePart(context.messageId, partIndex, {
					status: "completed",
					tool_result: part.tool_result,
				});
				streamingManager.completePart(context.messageId, partIndex);
				return {
					type: "tool.result",
					callId,
					result: part.tool_result,
				};
			}

			if (status === "error") {
				console.log(`[executor] Tool ${toolName} failed with error`);
				// Update SSE part with error data and mark complete
				streamingManager.updatePart(context.messageId, partIndex, {
					status: "error",
					tool_error: part.tool_error,
				});
				streamingManager.completePart(context.messageId, partIndex);
				return {
					type: "tool.result",
					callId,
					error: part.tool_error as { message: string },
				};
			}

			// Still pending or streaming - wait and check again
			await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
		}

		// Timeout - update the part to error status
		console.error(`[executor] Tool ${toolName} timed out after ${timeoutMs}ms`);

		await db
			.update(messageParts)
			.set({
				status: "error",
				tool_error: { message: `Tool execution timeout after ${timeoutMs}ms` },
				completed_at: new Date().toISOString(),
			})
			.where(eq(messageParts.id, partId));

		// Notify streaming UI of timeout with error data
		streamingManager.updatePart(context.messageId, partIndex, {
			status: "error",
			tool_error: { message: `Tool execution timeout after ${timeoutMs}ms` },
		});
		streamingManager.completePart(context.messageId, partIndex);

		return {
			type: "tool.result",
			callId,
			error: { message: `Tool execution timeout after ${timeoutMs}ms` },
		};
	} catch (error) {
		const errorMsg =
			error instanceof Error ? error.message : "Tool execution failed";
		console.error(`[executor] Error executing tool ${toolName}:`, errorMsg);

		return {
			type: "tool.result",
			callId,
			error: { message: errorMsg },
		};
	}
}
