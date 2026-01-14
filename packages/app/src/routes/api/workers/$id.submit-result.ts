/**
 * Worker Submit Result Endpoint
 *
 * POST /api/workers/:id/submit-result
 *
 * Workers call this endpoint to return tool execution results.
 * Requires Bearer token authentication.
 */

import { createFileRoute } from "@tanstack/react-router";
import { completeToolCall, failToolCall } from "~/db/queries/message-parts";
import { validateBearerToken } from "~/lib/auth";
import { validateWorkerSecret } from "~/registry/workers";

interface SubmitResultBody {
	partId: string;
	result?: unknown;
	error?: unknown;
}

export const Route = createFileRoute("/api/workers/$id/submit-result")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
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

					// Parse request body
					const body = (await request.json()) as SubmitResultBody;
					const { partId, result, error } = body;

					if (!partId) {
						return Response.json({ error: "Missing partId" }, { status: 400 });
					}

					// Update tool call with result or error
					if (error) {
						await failToolCall(partId, error);
					} else {
						await completeToolCall(partId, result);
					}

					return Response.json({ ok: true });
				} catch (error) {
					console.error("[workers.submit-result] Error:", error);
					return Response.json(
						{
							error: "Submit failed",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
