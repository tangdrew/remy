/**
 * Worker Registration Endpoint
 *
 * POST /api/workers/register
 *
 * Workers call this endpoint to register their tools and capabilities.
 * Creates a new worker record or updates existing one.
 *
 * Authentication: Bearer worker:workerId:secret
 */

import { createFileRoute } from "@tanstack/react-router";
import { hashSecret, validateBearerToken } from "@/lib/auth";
import { registerWorker } from "@/registry/workers";
import type { WorkerRegisterEvent } from "@/types/worker";

export const Route = createFileRoute("/api/workers/register")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					// Extract secret from Authorization header
					const auth = validateBearerToken(
						request.headers.get("Authorization"),
					);
					if (!auth) {
						return Response.json(
							{ error: "Missing or invalid Authorization header" },
							{ status: 401 },
						);
					}

					const body = (await request.json()) as WorkerRegisterEvent;

					// Verify workerId in body matches auth header
					if (body.workerId !== auth.workerId) {
						return Response.json(
							{ error: "Worker ID mismatch between body and auth header" },
							{ status: 400 },
						);
					}

					// Hash the secret from the auth header for storage
					const secretHash = await hashSecret(auth.secret);

					// Use name from event, or fall back to hostname from platform
					const displayName = body.name ?? body.platform?.hostname;

					// Register or update worker
					const worker = await registerWorker(body, secretHash, displayName);

					console.log(
						`[workers.register] Registered worker ${body.workerId} with ${body.tools?.length ?? 0} tools`,
					);

					return Response.json({ success: true, worker });
				} catch (error) {
					console.error("[workers.register] Error:", error);
					return Response.json(
						{
							error: "Registration failed",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
