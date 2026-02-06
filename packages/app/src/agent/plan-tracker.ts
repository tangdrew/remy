/**
 * Plan Tracker - Track progress through plan steps during AI execution
 *
 * Handles:
 * - Providing update_plan_step tool for agent to mark step progress
 * - Updating thread.plan.steps[N].status in database
 * - Frontend automatically syncs via Zero
 */

import { Type } from "@sinclair/typebox";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import type { ThreadPlan } from "@/types/thread";
import type { PiToolDefinition } from "./worker-tools";

/**
 * Create the update_plan_step tool for agents to mark step progress
 */
export function createPlanStepTool(threadId: string): PiToolDefinition[] {
	const updatePlanStepTool: PiToolDefinition = {
		name: "update_plan_step",
		label: "Update Plan Step",
		description:
			"Mark a plan step as running, completed, or failed. Call this to update progress through your execution plan. Use 'running' when you start a step, 'completed' when finished, or 'failed' if the step cannot be completed.",
		parameters: Type.Object({
			stepId: Type.String({
				description: "The ID of the step (e.g., step-1, step-2)",
			}),
			status: Type.Union(
				[
					Type.Literal("running"),
					Type.Literal("completed"),
					Type.Literal("failed"),
				],
				{
					description:
						"New status for the step: 'running' (started), 'completed' (finished successfully), 'failed' (cannot complete)",
				},
			),
		}),
		execute: async (_toolCallId, params) => {
			try {
				const { stepId, status } = params as {
					stepId: string;
					status: string;
				};

				console.log(
					`[plan-tracker] Updating step ${stepId} to ${status} in thread ${threadId}`,
				);

				await updatePlanStep(threadId, stepId, status);

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: true,
								stepId,
								status,
								message: `Step ${stepId} marked as ${status}`,
							}),
						},
					],
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[plan-tracker] Failed to update plan step in thread ${threadId}:`,
					errorMessage,
				);

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: false,
								error: errorMessage,
							}),
						},
					],
					isError: true,
				};
			}
		},
	};

	return [updatePlanStepTool];
}

/**
 * Update a plan step status in the database
 */
async function updatePlanStep(
	threadId: string,
	stepId: string,
	status: string,
): Promise<void> {
	const db = getDb();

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

	const plan = thread.plan as ThreadPlan;
	const step = plan.steps.find((s) => s.id === stepId);

	if (!step) {
		throw new Error(
			`Step ${stepId} not found in plan (available: ${plan.steps.map((s) => s.id).join(", ")})`,
		);
	}

	const validStatuses = ["pending", "running", "completed", "failed"];
	if (!validStatuses.includes(status)) {
		throw new Error(
			`Invalid status '${status}'. Must be one of: ${validStatuses.join(", ")}`,
		);
	}

	step.status = status as "pending" | "running" | "completed" | "failed";

	await db.update(threads).set({ plan }).where(eq(threads.id, threadId));

	console.log(
		`[plan-tracker] Successfully updated step ${stepId} to ${status} in thread ${threadId}`,
	);
}
