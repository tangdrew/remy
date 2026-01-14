/**
 * Worker Heartbeat Endpoint
 *
 * POST /api/workers/:id/heartbeat
 *
 * Workers call this endpoint every 30s to maintain "online" status.
 * Requires Bearer token authentication.
 */

import { createFileRoute } from "@tanstack/react-router";
import { validateBearerToken } from "~/lib/auth";
import { updateHeartbeat, validateWorkerSecret } from "~/registry/workers";

export const Route = createFileRoute("/api/workers/$id/heartbeat")({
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

					// Update heartbeat
					await updateHeartbeat(id);
					return Response.json({ success: true });
				} catch (error) {
					console.error("[workers.heartbeat] Error:", error);
					return Response.json(
						{
							error: "Heartbeat failed",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
