/**
 * Thread Resume Endpoint
 *
 * POST /api/threads/:threadId/resume
 *
 * Resumes an agent run for a thread that was paused (e.g. waiting for approval).
 * - Creates a synthetic user message with the resume reason
 * - Creates an assistant message placeholder
 * - Runs the agent in background with conversation history
 * - Returns { ok: true } immediately
 *
 * Pattern mirrors $threadId.run.ts but skips Zero sync waiting since
 * the messages are created server-side directly.
 */

import { createFileRoute } from "@tanstack/react-router";
import { createAgent, runAgent } from "@/agent";
import { loadProjectSkills, formatSkillsForPrompt } from "@/agent/skills";
import { createMessage } from "@/db/queries/messages";
import { createPart } from "@/db/queries/message-parts";
import { getThread } from "@/db/queries/threads";
import { streamingManager } from "@/streaming/manager";

function generateId(prefix: string): string {
	return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 21)}`;
}

export const Route = createFileRoute("/api/threads/$threadId/resume")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: { threadId: string };
			}) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { reason } = body as { reason?: string };

					// Validate thread exists
					const thread = await getThread(threadId);
					if (!thread) {
						return Response.json(
							{ error: "Thread not found" },
							{ status: 404 },
						);
					}

					console.log(
						`[thread.resume] Resuming agent for thread ${threadId}: ${reason || "no reason"}`,
					);

					// Create a synthetic user message with the resume context
					const resumeContent =
						reason || "The previous action has been approved. Please continue.";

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
						content: resumeContent,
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

					// Run agent in background
					runAgent(
						threadId,
						assistantMessageId,
						undefined,
						agentConfig.systemPrompt,
					).catch((err: unknown) => {
						console.error(
							`[thread.resume] Agent run failed for message ${assistantMessageId}:`,
							err,
						);
					});

					return Response.json({ ok: true, assistantMessageId });
				} catch (error) {
					console.error("[thread.resume] Error:", error);
					return Response.json(
						{
							error: "Failed to resume thread",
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
