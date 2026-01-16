/**
 * Plan Generator - Generates structured ThreadPlan from task context
 *
 * Uses Claude with structured output to generate an execution plan
 * for a given task, including step breakdown and confidence assessment.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import type { ThreadPlan } from "@/types/thread";

/**
 * Zod schema for ThreadPlan - used for structured output validation
 */
const ThreadPlanSchema = z.object({
	steps: z.array(
		z.object({
			id: z
				.string()
				.describe("Unique identifier for the step (e.g., step-1, step-2)"),
			title: z.string().describe("Brief, actionable title for the step"),
			description: z
				.string()
				.optional()
				.describe("Detailed description of what this step involves"),
			status: z
				.enum(["pending", "running", "completed", "failed"])
				.describe(
					"Current status of the step (always 'pending' for new plans)",
				),
		}),
	),
	confidence: z
		.enum(["high", "medium", "low"])
		.describe(
			"Confidence level in the plan. High: clear task with well-defined steps. Medium: some ambiguity or dependencies. Low: unclear requirements or significant unknowns.",
		),
	questions: z
		.array(z.string())
		.optional()
		.describe(
			"Questions to ask the user if the task is unclear or missing critical information",
		),
});

/**
 * System prompt for plan generation
 */
const PLAN_GENERATION_PROMPT = `You are a task planning assistant. Your job is to analyze a task and break it down into concrete, actionable steps.

When generating a plan:
1. Break the task into logical, sequential steps
2. Make each step clear and actionable
3. Assign a unique ID to each step (step-1, step-2, etc.)
4. All steps should start with status "pending"
5. Assess your confidence in the plan:
   - High: Task is clear with well-defined requirements
   - Medium: Some ambiguity but generally actionable
   - Low: Significant unknowns or unclear requirements
6. If confidence is medium or low, include questions to clarify the task

Keep steps focused and atomic - each step should represent a distinct piece of work.
If the task is a single, simple action, you may have just one step.`;

/**
 * Generates a ThreadPlan for a given task
 *
 * @param taskTitle - The title of the task
 * @param taskDescription - Optional description providing more context
 * @param threadContext - Optional context from the thread (e.g., user messages)
 * @returns A structured ThreadPlan with steps, confidence level, and optional questions
 */
export async function generateThreadPlan(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): Promise<ThreadPlan> {
	try {
		// Use Claude Sonnet for plan generation
		const anthropic = createAnthropic({
			apiKey: process.env.ANTHROPIC_API_KEY,
		});
		const model = anthropic("claude-sonnet-4-20250514");

		// Build the user prompt with available context
		let userPrompt = `Task: ${taskTitle}`;
		if (taskDescription) {
			userPrompt += `\n\nDescription: ${taskDescription}`;
		}
		if (threadContext) {
			userPrompt += `\n\nContext from conversation:\n${threadContext}`;
		}

		// Generate plan using AI SDK's generateObject with Zod schema
		const result = await generateObject({
			model,
			schema: ThreadPlanSchema,
			system: PLAN_GENERATION_PROMPT,
			prompt: userPrompt,
		});

		return result.object as ThreadPlan;
	} catch (error) {
		console.error("[plan-generator] Failed to generate plan:", error);

		// Return a fallback plan with low confidence
		return {
			steps: [
				{
					id: "step-1",
					title: taskTitle,
					description: taskDescription,
					status: "pending",
				},
			],
			confidence: "low",
			questions: [
				"The plan generation failed. Could you provide more details about what you'd like to accomplish?",
			],
		};
	}
}
