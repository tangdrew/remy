/**
 * Plan Tracker - read_plan / update_plan tools for agent plan management
 *
 * Replaces the old structured update_plan_step tool with two markdown-based tools:
 * - read_plan: Read the current plan markdown from the database
 * - update_plan: Write updated plan markdown (with checked checkboxes) to the database
 */

import { Type } from "@sinclair/typebox";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import type { PlanData } from "@/types/thread";
import { getPlanMarkdown } from "@/lib/plan-markdown";
import type { PiToolDefinition } from "./worker-tools";

/**
 * Read plan markdown from the database, converting legacy format if needed
 */
async function getPlanFromDb(threadId: string): Promise<string> {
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
		return "";
	}

	return getPlanMarkdown(thread.plan as PlanData);
}

/**
 * Write plan markdown to the database as { markdown: string }
 */
async function updatePlanInDb(
	threadId: string,
	markdown: string,
): Promise<void> {
	const db = getDb();
	await db
		.update(threads)
		.set({
			// biome-ignore lint/suspicious/noExplicitAny: JSONB field accepts any valid JSON
			plan: { markdown } as any,
			updated_at: new Date().toISOString(),
		})
		.where(eq(threads.id, threadId));
}

/**
 * Create the read_plan and update_plan tools for agents
 */
export function createPlanTools(threadId: string): PiToolDefinition[] {
	const readPlanTool: PiToolDefinition = {
		name: "read_plan",
		label: "Read Plan",
		description:
			"Read the current execution plan. Returns the plan as markdown with GFM checkboxes. Use this to see what steps remain.",
		parameters: Type.Object({}),
		execute: async () => {
			try {
				const markdown = await getPlanFromDb(threadId);

				return {
					content: [
						{
							type: "text",
							text: markdown || "(No plan found)",
						},
					],
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[plan-tracker] Failed to read plan for thread ${threadId}:`,
					errorMessage,
				);
				return {
					content: [
						{ type: "text", text: `Error reading plan: ${errorMessage}` },
					],
					isError: true,
				};
			}
		},
	};

	const updatePlanTool: PiToolDefinition = {
		name: "update_plan",
		label: "Update Plan",
		description:
			"Update the execution plan. Pass the full plan as markdown with GFM checkboxes. Mark completed steps with `- [x]` and pending steps with `- [ ]`.",
		parameters: Type.Object({
			markdown: Type.String({
				description:
					"The full updated plan in markdown format with GFM checkboxes",
			}),
		}),
		execute: async (_toolCallId, params) => {
			try {
				const { markdown } = params as { markdown: string };

				console.log(
					`[plan-tracker] Updating plan for thread ${threadId}`,
				);

				await updatePlanInDb(threadId, markdown);

				return {
					content: [
						{
							type: "text",
							text: "Plan updated successfully.",
						},
					],
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[plan-tracker] Failed to update plan for thread ${threadId}:`,
					errorMessage,
				);
				return {
					content: [
						{ type: "text", text: `Error updating plan: ${errorMessage}` },
					],
					isError: true,
				};
			}
		},
	};

	return [readPlanTool, updatePlanTool];
}
