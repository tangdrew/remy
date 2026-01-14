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
import { createAgent, runAgentWithStreaming } from "@/agent";
import { generateThreadTitle } from "@/agent/title-generator";
import { createWorkerTools } from "@/agent/worker-tools";
import { getMessage } from "@/db/queries/messages";
import { getThread, updateThread } from "@/db/queries/threads";
import type { TriggerRunData } from "@/lib/hub-client";
import { streamingManager } from "@/streaming/manager";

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
			POST: async ({ request, params }: { request: Request; params: { threadId: string } }) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { assistantMessageId, userMessageId, userContent } =
						body as TriggerRunData;

					if (!assistantMessageId || !userMessageId || !userContent) {
						return Response.json(
							{ error: "assistantMessageId, userMessageId, and userContent are required" },
							{ status: 400 },
						);
					}

					console.log(
						`[thread.run] Starting agent run for thread ${threadId}, message ${assistantMessageId}`,
					);

					// Wait for messages to be synced from Zero
					// Zero mutations create the messages on the client, which sync to the server
					// We need to wait for that sync to complete before proceeding
					const [userMessageExists, assistantMessageExists] = await Promise.all([
						waitForMessage(userMessageId),
						waitForMessage(assistantMessageId),
					]);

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
							{ error: "Assistant message not found - Zero sync may have failed" },
							{ status: 404 },
						);
					}

					console.log(`[thread.run] Messages synced, proceeding with agent run`);

					// Initialize streaming state for the assistant message
					streamingManager.startStream(assistantMessageId);

					// Get worker tools from online workers
					const workerTools = await createWorkerTools();

					// Create agent configuration
					const agentConfig = createAgent();

					// Run agent in background (non-blocking)
					// The agent will stream results via streamingManager
					runAgentWithStreaming(
						threadId,
						assistantMessageId,
						agentConfig,
						workerTools,
					).catch((err: unknown) => {
						console.error(
							`[thread.run] Agent run failed for message ${assistantMessageId}:`,
							err,
						);
						// Error handling is done inside runAgentWithStreaming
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
