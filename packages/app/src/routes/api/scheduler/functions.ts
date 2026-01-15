/**
 * Scheduler Functions API Endpoint
 *
 * GET /api/scheduler/functions
 *
 * Lists all registered scheduled functions with their metadata.
 */

import { createFileRoute } from "@tanstack/react-router";
import { functionRegistry } from "@/scheduler/functions/registry";

export const Route = createFileRoute("/api/scheduler/functions")({
	ssr: false,
	server: {
		handlers: {
			GET: async () => {
				try {
					const functions = functionRegistry.list().map((fn) => ({
						name: fn.name,
						description: fn.description,
						configSchema: fn.configSchema,
					}));

					return Response.json({ functions });
				} catch (error) {
					console.error("[api/scheduler/functions] Error:", error);
					return Response.json(
						{
							error: "Failed to list functions",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
