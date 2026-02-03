/**
 * Approval Decision Endpoint
 *
 * POST /api/approvals/:approvalId/decide
 *
 * Handles user decisions on tool call approvals.
 * Accepts a decision (approved/denied) and a remember scope (once/thread/global).
 * Updates the approval record and persists the permission based on scope.
 * Resumes the thread from waiting state if approved.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { approvals, threads } from "@/db/schema";
import { saveApprovalDecision } from "@/services/permissions";
import type { RememberScope } from "@/types/tool";

export const Route = createFileRoute("/api/approvals/$approvalId/decide")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: { approvalId: string };
			}) => {
				try {
					const { approvalId } = params;
					const body = await request.json();
					const {
						decision,
						rememberScope = "once",
						decidedBy,
					} = body as {
						decision: "approved" | "denied";
						rememberScope?: RememberScope;
						decidedBy?: string;
					};

					if (!decision || !["approved", "denied"].includes(decision)) {
						return Response.json(
							{ error: "decision must be 'approved' or 'denied'" },
							{ status: 400 },
						);
					}

					// Get the approval to find the thread
					const db = getDb();
					const [approval] = await db
						.select()
						.from(approvals)
						.where(eq(approvals.id, approvalId))
						.limit(1);

					if (!approval) {
						return Response.json(
							{ error: "Approval not found" },
							{ status: 404 },
						);
					}

					if (approval.status !== "pending") {
						return Response.json(
							{ error: `Approval already ${approval.status}` },
							{ status: 409 },
						);
					}

					// Save the decision and persist permission based on scope
					await saveApprovalDecision(
						approvalId,
						decision,
						rememberScope,
						decidedBy,
					);

					// Resume thread from waiting state
					await db
						.update(threads)
						.set({
							status: "active",
							waiting_reason: null,
							waiting_type: null,
							waiting_since: null,
							updated_at: new Date().toISOString(),
						})
						.where(eq(threads.id, approval.thread_id));

					console.log(
						`[approvals] Decision: ${decision} (scope: ${rememberScope}) for approval ${approvalId}, tool: ${approval.tool}`,
					);

					return Response.json({
						ok: true,
						decision,
						rememberScope,
						threadId: approval.thread_id,
					});
				} catch (error) {
					console.error("[approvals] Error:", error);
					return Response.json(
						{
							error: "Failed to process approval decision",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
