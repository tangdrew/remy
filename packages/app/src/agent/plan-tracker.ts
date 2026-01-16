/**
 * Plan Tracker - Track progress through plan steps during AI execution
 *
 * Handles:
 * - Providing update_plan_step tool for agent to mark step progress
 * - Updating thread.plan.steps[N].status in database
 * - Frontend automatically syncs via Zero
 */

import type { Tool } from "ai";
import { jsonSchema } from "ai";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import type { ThreadPlan } from "@/types/thread";

// biome-ignore lint/suspicious/noExplicitAny: Required for AI SDK Tool type compatibility
type AnyTool = Tool<any, any>;

/**
 * Create the update_plan_step tool for agents to mark step progress
 */
export function createPlanStepTool(threadId: string): Record<string, AnyTool> {
	const updatePlanStepTool: AnyTool = {
		description:
			"Mark a plan step as running, completed, or failed. Call this to update progress through your execution plan. Use 'running' when you start a step, 'completed' when finished, or 'failed' if the step cannot be completed.",
		inputSchema: jsonSchema({
			type: "object",
			properties: {
				stepId: {
					type: "string",
					description: "The ID of the step (e.g., step-1, step-2)",
				},
				status: {
					type: "string",
					enum: ["running", "completed", "failed"],
					description:
						"New status for the step: 'running' (started), 'completed' (finished successfully), 'failed' (cannot complete)",
				},
			},
			required: ["stepId", "status"],
		}),
		execute: async (args: { stepId: string; status: string }) => {
			try {
				const { stepId, status } = args;

				console.log(
					`[plan-tracker] Updating step ${stepId} to ${status} in thread ${threadId}`,
				);

				// Update the database
				await updatePlanStep(threadId, stepId, status);

				return {
					success: true,
					stepId,
					status,
					message: `Step ${stepId} marked as ${status}`,
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[plan-tracker] Failed to update plan step in thread ${threadId}:`,
					errorMessage,
				);

				return {
					success: false,
					error: errorMessage,
				};
			}
		},
	};

	return {
		update_plan_step: updatePlanStepTool,
	};
}

/**
 * Update a plan step status in the database
 *
 * @param threadId - Thread ID containing the plan
 * @param stepId - Step ID (e.g., "step-1")
 * @param status - New status: "running", "completed", or "failed"
 */
async function updatePlanStep(
	threadId: string,
	stepId: string,
	status: string,
): Promise<void> {
	const db = getDb();

	// Get the current thread
	const [thread] = await db
		.select()
		.from(threads)
		.where(eq(threads.id, threadId))
		.limit(1);

	if (!thread) {
		throw new Error(`Thread ${threadId} not found`);
	}

	if (!thread.plan) {
		throw new Error(`Thread ${threadId} has no plan`);
	}

	// Update the plan
	const plan = thread.plan as ThreadPlan;
	const step = plan.steps.find((s) => s.id === stepId);

	if (!step) {
		throw new Error(
			`Step ${stepId} not found in plan (available: ${plan.steps.map((s) => s.id).join(", ")})`,
		);
	}

	// Validate status
	const validStatuses = ["pending", "running", "completed", "failed"];
	if (!validStatuses.includes(status)) {
		throw new Error(
			`Invalid status '${status}'. Must be one of: ${validStatuses.join(", ")}`,
		);
	}

	// Update the step status
	step.status = status as "pending" | "running" | "completed" | "failed";

	// Save back to database
	await db.update(threads).set({ plan }).where(eq(threads.id, threadId));

	console.log(
		`[plan-tracker] Successfully updated step ${stepId} to ${status} in thread ${threadId}`,
	);
}
