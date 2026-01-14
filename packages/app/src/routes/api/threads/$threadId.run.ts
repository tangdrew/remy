/**
 * Thread Run Endpoint
 *
 * POST /api/threads/:threadId/run
 *
 * Triggers an agent run for a thread with streaming support.
 * - Accepts { assistantMessageId } in body
 * - Gets worker tools via createWorkerTools()
 * - Creates agent config via createAgent()
 * - Runs runAgentWithStreaming() in background (non-blocking)
 * - Returns { ok: true } immediately
 *
 * The agent run happens asynchronously and streams results via streamingManager.
 * Clients should connect to /api/messages/:messageId/stream to receive updates.
 */

import { createFileRoute } from "@tanstack/react-router";
import { createAgent, runAgentWithStreaming } from "~/agent";
import { createWorkerTools } from "~/agent/worker-tools";
import { streamingManager } from "~/streaming/manager";

export const Route = createFileRoute("/api/threads/$threadId/run")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({ request, params }: { request: Request; params: { threadId: string } }) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { assistantMessageId } = body as { assistantMessageId: string };

					if (!assistantMessageId) {
						return Response.json(
							{ error: "assistantMessageId is required" },
							{ status: 400 },
						);
					}

					console.log(
						`[thread.run] Starting agent run for thread ${threadId}, message ${assistantMessageId}`,
					);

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
