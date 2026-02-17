/**
 * Thread Plan Endpoint
 *
 * PUT /api/threads/:threadId/plan
 *
 * Updates the plan JSONB field on a thread. Used by the plan editor.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";

export const Route = createFileRoute("/api/threads/$threadId/plan")({
	ssr: false,
	server: {
		handlers: {
			PUT: async ({
				request,
				params,
			}: {
				request: Request;
				params: { threadId: string };
			}) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { plan } = body as { plan: { markdown: string } };

					if (!plan || typeof plan.markdown !== "string") {
						return Response.json(
							{ error: "plan.markdown is required" },
							{ status: 400 },
						);
					}

					const db = getDb();
					await db
						.update(threads)
						.set({
							// biome-ignore lint/suspicious/noExplicitAny: JSONB field
							plan: plan as any,
							updated_at: new Date().toISOString(),
						})
						.where(eq(threads.id, threadId));

					return Response.json({ ok: true });
				} catch (error) {
					console.error("[thread.plan] Error:", error);
					return Response.json(
						{
							error: "Failed to update plan",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
