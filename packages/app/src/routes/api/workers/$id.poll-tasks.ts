/**
 * Worker Poll Tasks Endpoint
 *
 * GET /api/workers/:id/poll-tasks
 *
 * Workers long-poll this endpoint to receive pending tool calls.
 * Uses 30s timeout with 1s interval.
 * Requires Bearer token authentication.
 */

import { createFileRoute } from "@tanstack/react-router";
import { claimToolCall, getPendingToolCalls } from "@/db/queries/message-parts";
import { validateBearerToken } from "@/lib/auth";
import { validateWorkerSecret } from "@/registry/workers";

const POLL_TIMEOUT_MS = 30_000; // 30 seconds
const POLL_INTERVAL_MS = 1_000; // 1 second

export const Route = createFileRoute("/api/workers/$id/poll-tasks")({
	ssr: false,
	server: {
		handlers: {
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: { id: string };
			}) => {
				const { id } = params;

				try {
					// Authenticate
					const auth = validateBearerToken(
						request.headers.get("Authorization"),
					);
					if (!auth || auth.workerId !== id) {
						return Response.json({ error: "Unauthorized" }, { status: 401 });
					}

					const valid = await validateWorkerSecret(id, auth.secret);
					if (!valid) {
						return Response.json({ error: "Invalid secret" }, { status: 401 });
					}

					// Long-poll for tasks
					const startTime = Date.now();
					while (Date.now() - startTime < POLL_TIMEOUT_MS) {
						const pendingParts = await getPendingToolCalls(10);
						const tasks = [];

						for (const part of pendingParts) {
							const claimed = await claimToolCall(part.id, id);
							if (claimed) {
								tasks.push({
									partId: part.id,
									callId: part.tool_call_id,
									tool: part.tool_name,
									arguments: part.tool_arguments,
								});
							}
						}

						if (tasks.length > 0) {
							return Response.json({ tasks });
						}

						// Wait before checking again
						await new Promise((resolve) =>
							setTimeout(resolve, POLL_INTERVAL_MS),
						);
					}

					// Timeout - return empty tasks
					return Response.json({ tasks: [] });
				} catch (error) {
					console.error("[workers.poll-tasks] Error:", error);
					return Response.json(
						{
							error: "Poll failed",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
