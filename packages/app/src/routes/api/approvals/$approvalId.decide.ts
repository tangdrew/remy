/**
 * Approval Decision Endpoint
 *
 * POST /api/approvals/:approvalId/decide
 *
 * Handles user decisions on tool call approvals.
 * Accepts a decision (approved/denied) and a remember scope (once/thread/global).
 * Updates the approval record and persists the permission based on scope.
 * Resumes the thread from waiting state.
 * If approved: triggers a new agent run so the agent can retry the tool.
 * If denied: triggers a new agent run with a denial message so the agent can respond.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { createAgent, runAgent } from "@/agent";
import { loadProjectSkills, formatSkillsForPrompt } from "@/agent/skills";
import { getDb } from "@/db/instance";
import { createMessage } from "@/db/queries/messages";
import { createPart } from "@/db/queries/message-parts";
import { approvals, threads } from "@/db/schema";
import { saveApprovalDecision } from "@/services/permissions";
import { streamingManager } from "@/streaming/manager";
import type { RememberScope } from "@/types/tool";

function generateId(prefix: string): string {
	return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 21)}`;
}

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

					// Trigger agent resume in background (fire-and-forget)
					// Both approved and denied get a resume so the agent can react
					const resumeReason =
						decision === "approved"
							? `User approved tool: ${approval.tool}. Please retry the tool call and continue.`
							: `User denied tool: ${approval.tool}. The tool will not be executed. Please continue without it and inform the user.`;

					resumeAgent(approval.thread_id, resumeReason).catch((err) => {
						console.error(
							`[approvals] Failed to trigger resume for thread ${approval.thread_id}:`,
							err,
						);
					});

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

/**
 * Resume agent after approval decision.
 * Creates a synthetic user message and starts a new agent run.
 */
async function resumeAgent(threadId: string, reason: string): Promise<void> {
	console.log(
		`[approvals] Resuming agent for thread ${threadId}: ${reason}`,
	);

	// Create synthetic user message with resume context
	const userMessageId = generateId("msg");
	await createMessage({
		id: userMessageId,
		threadId,
		role: "user",
		content: "",
		status: "completed",
	});

	await createPart({
		messageId: userMessageId,
		partIndex: 0,
		type: "text",
		status: "completed",
		content: reason,
	});

	// Create assistant placeholder
	const assistantMessageId = generateId("msg");
	await createMessage({
		id: assistantMessageId,
		threadId,
		role: "assistant",
		content: "",
		status: "streaming",
	});

	// Initialize streaming
	streamingManager.startStream(assistantMessageId);

	// Load agent skills
	const skills = await loadProjectSkills();
	const skillsPromptSection = formatSkillsForPrompt(skills);

	const agentConfig = createAgent(
		skillsPromptSection
			? { systemPrompt: createAgent().systemPrompt + skillsPromptSection }
			: undefined,
	);

	// Run agent (fire-and-forget)
	runAgent(
		threadId,
		assistantMessageId,
		undefined,
		agentConfig.systemPrompt,
	).catch((err: unknown) => {
		console.error(
			`[approvals] Agent run failed for message ${assistantMessageId}:`,
			err,
		);
	});
}
