/**
 * Thread Run Endpoint
 *
 * POST /api/threads/:threadId/run
 *
 * Triggers an agent run for a thread with streaming support.
 * - Accepts message IDs in body (user message + assistant placeholder created by Zero)
 * - Waits for messages to sync from Zero before proceeding
 * - Gets worker tools via createWorkerTools()
 * - Creates agent config via createAgent()
 * - Runs runAgentWithStreaming() in background (non-blocking)
 * - Returns { ok: true } immediately
 *
 * The agent run happens asynchronously and streams results via streamingManager.
 * Clients should connect to /api/messages/:messageId/stream to receive updates.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { createAgent, runAgentWithHarness } from "@/agent";
import type { HarnessType } from "@/agent/harness";
import { loadProjectSkills, formatSkillsForPrompt } from "@/agent/skills";
import { generateThreadTitle } from "@/agent/title-generator";
import { createWorkerTools } from "@/agent/worker-tools";
import { getDb } from "@/db/instance";
import { getMessage } from "@/db/queries/messages";
import { getThread, updateThread } from "@/db/queries/threads";
import { threads } from "@/db/schema";
import type { TriggerRunData } from "@/lib/hub-client";
import { streamingManager } from "@/streaming/manager";
import type { ThreadPlan } from "@/types/thread";

/**
 * Wait for a message to exist in the database (created by Zero sync)
 * Polls with exponential backoff up to maxWaitMs
 */
async function waitForMessage(
	messageId: string,
	maxWaitMs = 5000,
): Promise<boolean> {
	const startTime = Date.now();
	let delay = 10; // Start with 10ms delay

	while (Date.now() - startTime < maxWaitMs) {
		const message = await getMessage(messageId);
		if (message) {
			return true;
		}
		// Wait with exponential backoff (10ms, 20ms, 40ms, 80ms, etc.)
		await new Promise((resolve) => setTimeout(resolve, delay));
		delay = Math.min(delay * 2, 500); // Cap at 500ms between polls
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
					// Zero mutations create the messages on the client, which sync to the server
					// We need to wait for that sync to complete before proceeding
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

				// Initialize streaming state for the assistant message
				streamingManager.startStream(assistantMessageId);

					// Get worker tools from online workers
					const workerTools = await createWorkerTools();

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

						const plan = threadRow.plan as ThreadPlan;

						// Build a system prompt that includes the plan with step IDs
						const planSteps = plan.steps
							.map(
								(
									step: {
										id: string;
										title: string;
										description?: string;
										status: string;
									},
									idx: number,
								) =>
									`${idx + 1}. [${step.id}] ${step.title}${step.description ? `: ${step.description}` : ""} (status: ${step.status})`,
							)
							.join("\n");

						const planPrompt = `
You are executing an approved plan for this task. The plan consists of the following steps:

${planSteps}

## ⚠️ MANDATORY: Progress Tracking with update_plan_step

You MUST call the update_plan_step tool to track your progress. This is NOT optional:

1. **Before starting each step**: Call update_plan_step(stepId="step-X", status="running")
   Example: update_plan_step(stepId="step-1", status="running")

2. **After completing each step**: Call update_plan_step(stepId="step-X", status="completed")
   Example: update_plan_step(stepId="step-1", status="completed")

3. **If a step fails**: Call update_plan_step(stepId="step-X", status="failed")
   Example: update_plan_step(stepId="step-1", status="failed")

The user is watching real-time progress updates in the UI. Without these calls, they won't see which step you're working on.

## Requesting User Input

When you need information from the user to proceed, use the request_user_input tool:
- Call request_user_input when you're missing required details (dates, names, preferences)
- Call request_user_input when you need a decision or choice from the user
- Call request_user_input when instructions are ambiguous and you need clarification

IMPORTANT: After calling request_user_input, STOP and wait. Do not continue with other actions.
The thread will be paused until the user responds. Your message should clearly explain what you need.

## Execution Guidelines

1. Execute steps in order
2. **ALWAYS** call update_plan_step before and after each step
3. Mark each step as completed before moving to the next
4. If you need information to complete a step, use request_user_input and wait
5. Do not guess or assume - ask the user when uncertain

Confidence level: ${plan.confidence}
${plan.questions ? `\nQuestions that were asked during planning: ${plan.questions.join("; ")}` : ""}
`;

						agentConfig = createAgent({
							systemPrompt: planPrompt + skillsPromptSection,
						});
					}

					// Run agent in background (non-blocking)
					// The agent will stream results via streamingManager
					// Default to claude-code harness, can override with AGENT_HARNESS env var
					const harnessType = (process.env.AGENT_HARNESS ||
						"claude-code") as HarnessType;
					runAgentWithHarness(
						threadId,
						assistantMessageId,
						workerTools,
						harnessType,
						agentConfig.systemPrompt,
					).catch((err: unknown) => {
						console.error(
							`[thread.run] Agent run failed for message ${assistantMessageId}:`,
							err,
						);
						// Error handling is done inside runAgentWithHarness
					});

					// Trigger async title generation for threads without titles
					// This is fire-and-forget to avoid blocking the run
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
