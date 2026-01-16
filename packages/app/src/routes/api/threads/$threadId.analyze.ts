/**
 * Thread Analyze Endpoint
 *
 * POST /api/threads/:threadId/analyze
 *
 * Generates a ThreadPlan for a thread by:
 * 1. Loading the thread and associated task context
 * 2. Calling AI with structured output to generate a ThreadPlan
 * 3. Updating thread with plan JSON, status='planning'
 * 4. Returning the generated plan to the frontend
 *
 * The plan includes:
 * - steps: Array of actionable steps with IDs, titles, descriptions
 * - confidence: Assessment of plan clarity (high/medium/low)
 * - questions: Optional questions if task is unclear
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { generateThreadPlan } from "@/agent/plan-generator";
import { getDb } from "@/db/instance";
import { getThreadMessagesWithParts } from "@/db/queries/messages";
import { getThread } from "@/db/queries/threads";
import { threads } from "@/db/schema";

export const Route = createFileRoute("/api/threads/$threadId/analyze")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
				params,
			}: {
				request: Request;
				params: { threadId: string };
			}) => {
				try {
					const { threadId } = params;

					console.log(
						`[thread.analyze] Starting plan generation for thread ${threadId}`,
					);

					// Get the thread
					const thread = await getThread(threadId);
					if (!thread) {
						return Response.json(
							{ error: "Thread not found" },
							{ status: 404 },
						);
					}

					// Get thread messages to understand context
					const messages = await getThreadMessagesWithParts(threadId);

					// Build context from user messages
					const userMessages = messages
						.filter((msg) => msg.role === "user")
						.map((msg) => msg.content)
						.join("\n\n");

					// Get task details if thread is linked to a task
					const taskTitle = thread.title || "Untitled Task";
					let taskDescription: string | undefined;

					// If thread has a task_id, we could load task details here
					// For now, we'll use the thread title and message context
					const db = getDb();
					const [threadRow] = await db
						.select()
						.from(threads)
						.where(eq(threads.id, threadId))
						.limit(1);

					// Check if thread has a task_id - log for debugging
					if (threadRow?.task_id) {
						console.log(
							`[thread.analyze] Thread linked to task ${threadRow.task_id}`,
						);
						// Future enhancement: Load task details from tasks table
					}

					// Generate the plan using AI
					console.log(`[thread.analyze] Generating plan for: ${taskTitle}`);
					const plan = await generateThreadPlan(
						taskTitle,
						taskDescription,
						userMessages,
					);

					console.log(
						`[thread.analyze] Plan generated with ${plan.steps.length} steps, confidence: ${plan.confidence}`,
					);

					// Update thread with plan and status
					const now = new Date().toISOString();
					await db
						.update(threads)
						.set({
							// biome-ignore lint/suspicious/noExplicitAny: JSONB field accepts any valid JSON
							plan: plan as any,
							status: "planning",
							updated_at: now,
						})
						.where(eq(threads.id, threadId));

					console.log(`[thread.analyze] Thread updated with plan`);

					// Return the generated plan
					return Response.json({
						ok: true,
						plan,
					});
				} catch (error) {
					console.error("[thread.analyze] Error:", error);
					return Response.json(
						{
							error: "Failed to generate plan",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
