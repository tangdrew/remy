/**
 * Thread Control Tools - Human-in-the-Loop patterns for AI execution
 *
 * Provides tools for agents to interact with thread state:
 * - request_user_input: Pause execution and wait for user response
 *
 * This enables the AI to yield control back to the user when it needs
 * clarification, decisions, or additional context before proceeding.
 */

import { Type } from "@sinclair/typebox";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import type { PiToolDefinition } from "./worker-tools";

/**
 * Create thread control tools for agents
 *
 * @param threadId - Thread ID for state updates
 * @returns Array of Pi ToolDefinition objects
 */
export function createThreadControlTools(
	threadId: string,
): PiToolDefinition[] {
	const requestUserInputTool: PiToolDefinition = {
		name: "request_user_input",
		label: "Request User Input",
		description: `Request information or clarification from the user. Use this tool when you need:
- Missing details required to proceed (dates, names, preferences, etc.)
- A decision or choice from the user
- Clarification on ambiguous instructions
- Approval before taking a significant action

IMPORTANT: After calling this tool, you should stop and wait. Do not continue with other actions.
The thread will be paused until the user responds. Include clear questions in your response message.`,
		parameters: Type.Object({
			reason: Type.String({
				description:
					"Brief description of what you need from the user (shown in UI as waiting reason). Keep concise but informative.",
			}),
			questions: Type.Optional(
				Type.Array(Type.String(), {
					description:
						"Optional list of specific questions. Helps structure your request clearly.",
				}),
			),
		}),
		execute: async (_toolCallId, params) => {
			try {
				const { reason, questions } = params as {
					reason: string;
					questions?: string[];
				};

				console.log(
					`[thread-control] Setting thread ${threadId} to waiting state: ${reason}`,
				);

				let fullReason = reason;
				if (questions && questions.length > 0) {
					fullReason = `${reason}\n\nQuestions:\n${questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`;
				}

				await setThreadWaiting(threadId, fullReason, "question");

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: true,
								threadId,
								waitingType: "question",
								reason: fullReason,
								message:
									"Thread paused. Waiting for user input. The user will see your message and can respond when ready. Do not continue with other actions - wait for their response.",
							}),
						},
					],
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[thread-control] Failed to set waiting state for thread ${threadId}:`,
					errorMessage,
				);

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: false,
								error: `Failed to set waiting state: ${errorMessage}`,
							}),
						},
					],
					isError: true,
				};
			}
		},
	};

	return [requestUserInputTool];
}

/**
 * Set thread to waiting state in the database
 */
async function setThreadWaiting(
	threadId: string,
	reason: string,
	waitingType: "question" | "approval" | "manual",
): Promise<void> {
	const db = getDb();

	const [thread] = await db
		.select()
		.from(threads)
		.where(eq(threads.id, threadId))
		.limit(1);

	if (!thread) {
		throw new Error(`Thread ${threadId} not found`);
	}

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
