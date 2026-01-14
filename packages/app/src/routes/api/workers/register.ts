/**
 * Worker Registration Endpoint
 *
 * POST /api/workers/register
 *
 * Workers call this endpoint to register their tools and capabilities.
 * Creates a new worker record or updates existing one.
 */

import { createFileRoute } from "@tanstack/react-router";
import { hashSecret } from "~/lib/auth";
import { registerWorker } from "~/registry/workers";
import type { WorkerRegisterEvent } from "~/types/worker";

export const Route = createFileRoute("/api/workers/register")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					const body = (await request.json()) as WorkerRegisterEvent;

					// Hash the secret for storage
					const secretHash = await hashSecret(body.secretHash || body.workerId);

					// Register or update worker
					const worker = await registerWorker(body, secretHash);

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
