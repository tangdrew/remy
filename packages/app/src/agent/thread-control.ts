/**
 * Thread Control Tools - Human-in-the-Loop patterns for AI execution
 *
 * Provides tools for agents to interact with thread state:
 * - request_user_input: Pause execution and wait for user response
 *
 * This enables the AI to yield control back to the user when it needs
 * clarification, decisions, or additional context before proceeding.
 */

import type { Tool } from "ai";
import { jsonSchema } from "ai";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";

// biome-ignore lint/suspicious/noExplicitAny: Required for AI SDK Tool type compatibility
type AnyTool = Tool<any, any>;

/**
 * Create thread control tools for agents
 *
 * @param threadId - Thread ID for state updates
 * @returns Record of AI SDK compatible tools
 */
export function createThreadControlTools(
	threadId: string,
): Record<string, AnyTool> {
	const requestUserInputTool: AnyTool = {
		description: `Request information or clarification from the user. Use this tool when you need:
- Missing details required to proceed (dates, names, preferences, etc.)
- A decision or choice from the user
- Clarification on ambiguous instructions
- Approval before taking a significant action

IMPORTANT: After calling this tool, you should stop and wait. Do not continue with other actions.
The thread will be paused until the user responds. Include clear questions in your response message.`,
		inputSchema: jsonSchema({
			type: "object",
			properties: {
				reason: {
					type: "string",
					description:
						"Brief description of what you need from the user (shown in UI as waiting reason). Keep concise but informative, e.g., 'Need ceremony date and guest count' or 'Awaiting approval for file changes'.",
				},
				questions: {
					type: "array",
					items: { type: "string" },
					description:
						"Optional list of specific questions. Helps structure your request clearly.",
				},
			},
			required: ["reason"],
		}),
		execute: async (args: { reason: string; questions?: string[] }) => {
			try {
				const { reason, questions } = args;

				console.log(
					`[thread-control] Setting thread ${threadId} to waiting state: ${reason}`,
				);

				// Build full reason with questions if provided
				let fullReason = reason;
				if (questions && questions.length > 0) {
					fullReason = `${reason}\n\nQuestions:\n${questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`;
				}

				// Update thread to waiting state
				await setThreadWaiting(threadId, fullReason, "question");

				return {
					success: true,
					threadId,
					waitingType: "question",
					reason: fullReason,
					message:
						"Thread paused. Waiting for user input. The user will see your message and can respond when ready. Do not continue with other actions - wait for their response.",
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[thread-control] Failed to set waiting state for thread ${threadId}:`,
					errorMessage,
				);

				return {
					success: false,
					error: `Failed to set waiting state: ${errorMessage}`,
				};
			}
		},
	};

	return {
		request_user_input: requestUserInputTool,
	};
}

/**
 * Set thread to waiting state in the database
 *
 * @param threadId - Thread ID to update
 * @param reason - Human-readable description of what's needed
 * @param waitingType - Classification: 'question' | 'approval' | 'manual'
 */
async function setThreadWaiting(
	threadId: string,
	reason: string,
	waitingType: "question" | "approval" | "manual",
): Promise<void> {
	const db = getDb();

	// Verify thread exists
	const [thread] = await db
		.select()
		.from(threads)
		.where(eq(threads.id, threadId))
		.limit(1);

	if (!thread) {
		throw new Error(`Thread ${threadId} not found`);
	}

	// Update thread to waiting state
	await db
		.update(threads)
		.set({
			status: "waiting",
			waiting_reason: reason,
			waiting_type: waitingType,
			waiting_since: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		})
		.where(eq(threads.id, threadId));

	console.log(
		`[thread-control] Thread ${threadId} set to waiting state (${waitingType}): ${reason.substring(0, 50)}...`,
	);
}
