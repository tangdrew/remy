/**
 * Thread Run Endpoint
 *
 * POST /api/threads/:threadId/run
 *
 * Triggers an agent run for a thread with streaming support.
 * - Accepts message IDs in body (user message + assistant placeholder created by Zero)
 * - Waits for messages to sync from Zero before proceeding
 * - Creates agent config via createAgent()
 * - Runs runAgent() in background (tools built internally via tool runtime service)
 * - Returns { ok: true } immediately
 *
 * The agent run happens asynchronously and streams results via streamingManager.
 * Clients should connect to /api/messages/:messageId/stream to receive updates.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { createAgent, runAgent } from "@/agent";
import { runRegistry } from "@/agent/run-registry";
import { loadProjectSkills, formatSkillsForPrompt } from "@/agent/skills";
import { generateThreadTitle } from "@/agent/title-generator";
import { getDb } from "@/db/instance";
import { getMessage } from "@/db/queries/messages";
import { getThread, updateThread } from "@/db/queries/threads";
import { threads } from "@/db/schema";
import type { TriggerRunData } from "@/lib/hub-client";
import { streamingManager } from "@/streaming/manager";
import type { PlanData } from "@/types/thread";
import { getPlanMarkdown } from "@/lib/plan-markdown";

/**
 * Wait for a message to exist in the database (created by Zero sync)
 * Polls with exponential backoff up to maxWaitMs
 */
async function waitForMessage(
	messageId: string,
	maxWaitMs = 5000,
): Promise<boolean> {
	const startTime = Date.now();
	let delay = 10;

	while (Date.now() - startTime < maxWaitMs) {
		const message = await getMessage(messageId);
		if (message) {
			return true;
		}
		await new Promise((resolve) => setTimeout(resolve, delay));
		delay = Math.min(delay * 2, 500);
	}
	return false;
}

export const Route = createFileRoute("/api/threads/$threadId/run")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: { threadId: string };
			}) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { assistantMessageId, userMessageId, userContent } =
						body as TriggerRunData;

					if (!assistantMessageId || !userMessageId || !userContent) {
						return Response.json(
							{
								error:
									"assistantMessageId, userMessageId, and userContent are required",
							},
							{ status: 400 },
						);
					}

					console.log(
						`[thread.run] Starting agent run for thread ${threadId}, message ${assistantMessageId}`,
					);

					// Wait for messages to be synced from Zero
					const [userMessageExists, assistantMessageExists] = await Promise.all(
						[waitForMessage(userMessageId), waitForMessage(assistantMessageId)],
					);

					if (!userMessageExists) {
						console.error(
							`[thread.run] User message ${userMessageId} not found after waiting`,
						);
						return Response.json(
							{ error: "User message not found - Zero sync may have failed" },
							{ status: 404 },
						);
					}

					if (!assistantMessageExists) {
						console.error(
							`[thread.run] Assistant message ${assistantMessageId} not found after waiting`,
						);
						return Response.json(
							{
								error:
									"Assistant message not found - Zero sync may have failed",
							},
							{ status: 404 },
						);
					}

				console.log(
					`[thread.run] Messages synced, proceeding with agent run`,
				);

				// Cancel any active run for this thread
				const cancelledMessageId = runRegistry.cancel(threadId);
				if (cancelledMessageId) {
					console.log(`[thread.run] Cancelled active run (message ${cancelledMessageId})`);
					// Brief delay to let cancellation finalize
					await new Promise(resolve => setTimeout(resolve, 50));
				}

				// Register this run and get abort signal
				const signal = runRegistry.register(threadId, assistantMessageId);

				// Initialize streaming state for the assistant message
				streamingManager.startStream(assistantMessageId);

					// Check if thread has an approved plan by querying the database directly
					const db = getDb();
					const [threadRow] = await db
						.select()
						.from(threads)
						.where(eq(threads.id, threadId))
						.limit(1);

					// Load agent skills from .agents/skills/
					const skills = await loadProjectSkills();
					const skillsPromptSection = formatSkillsForPrompt(skills);
					if (skills.length > 0) {
						console.log(
							`[thread.run] Loaded ${skills.length} agent skill(s): ${skills.map((s) => s.name).join(", ")}`,
						);
					}

					let agentConfig = createAgent(
						skillsPromptSection
							? { systemPrompt: createAgent().systemPrompt + skillsPromptSection }
							: undefined,
					);

					// Check if thread has an approved plan (plan field exists and plan_approved_at is set)
					if (threadRow?.plan && threadRow.plan_approved_at) {
						console.log(
							`[thread.run] Thread has approved plan, injecting into system prompt`,
						);

						const planMarkdown = getPlanMarkdown(threadRow.plan as PlanData);

						const planPrompt = `
You are executing an approved plan for this task. Here is your plan:

${planMarkdown}

## MANDATORY: Progress Tracking with update_plan

You MUST use the read_plan and update_plan tools to track your progress:

1. Use read_plan to see the current state of the plan
2. After completing each step, use update_plan to check off the step by changing \`- [ ]\` to \`- [x]\`
3. Always pass the FULL updated plan markdown when calling update_plan

The user is watching real-time progress updates in the UI. Without these calls, they won't see your progress.

## Requesting User Input

When you need information from the user to proceed, use the request_user_input tool.

IMPORTANT: After calling request_user_input, STOP and wait. Do not continue with other actions.

## Execution Guidelines

1. Execute steps in order
2. Use update_plan to check off each step as you complete it
3. If you need information to complete a step, use request_user_input and wait
4. Do not guess or assume - ask the user when uncertain
`;

						agentConfig = createAgent({
							systemPrompt: planPrompt + skillsPromptSection,
						});
					}

					// Run agent in background (non-blocking)
					// Tool building is now handled internally by runAgent via the tool runtime service
					runAgent(
						threadId,
						assistantMessageId,
						undefined,
						agentConfig.systemPrompt,
						signal,
					).catch((err: unknown) => {
						console.error(
							`[thread.run] Agent run failed for message ${assistantMessageId}:`,
							err,
						);
					});

					// Trigger async title generation for threads without titles
					getThread(threadId)
						.then(async (thread) => {
							if (thread && !thread.title) {
								const title = await generateThreadTitle(userContent);
								await updateThread(threadId, { title, isTitleGenerated: true });
								console.log(
									`[thread.run] Generated title for thread ${threadId}: ${title}`,
								);
							}
						})
						.catch((err) => {
							console.error(
								`[thread.run] Failed to generate title for thread ${threadId}:`,
								err,
							);
						});

					// Return immediately - client should connect to stream endpoint
					return Response.json({ ok: true });
				} catch (error) {
					console.error("[thread.run] Error:", error);
					return Response.json(
						{
							error: "Failed to start agent run",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
