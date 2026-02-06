/**
 * Plan Generator - Generates structured ThreadPlan from task context
 *
 * Uses Pi runtime with Claude Sonnet to generate structured execution plans
 * for given tasks, including step breakdown and confidence assessment.
 */

import { createAgentSession, DefaultResourceLoader } from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";
import type { ThreadPlan } from "@/types/thread";
import { getAuthStorage, getModelRegistry } from "@/pi";

/**
 * System prompt for plan generation
 */
const PLAN_GENERATION_SYSTEM_PROMPT = `You are a task planning assistant. Your job is to analyze a task and break it down into concrete, actionable steps.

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
If the task is a single, simple action, you may have just one step.

IMPORTANT: You MUST respond with ONLY a valid JSON object in this exact format, with no additional text:
{
  "steps": [
    {
      "id": "step-1",
      "title": "Brief step title",
      "description": "Optional detailed description",
      "status": "pending"
    }
  ],
  "confidence": "high",
  "questions": ["Optional question if unclear"]
}`;

/**
 * Build user prompt from task context
 */
function buildUserPrompt(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): string {
	let userPrompt = `Task: ${taskTitle}`;
	if (taskDescription) {
		userPrompt += `\n\nDescription: ${taskDescription}`;
	}
	if (threadContext) {
		userPrompt += `\n\nContext from conversation:\n${threadContext}`;
	}
	return userPrompt;
}

/**
 * Generates a ThreadPlan for a given task
 *
 * Uses Pi with Sonnet to generate a structured execution plan.
 *
 * @param taskTitle - The title of the task
 * @param taskDescription - Optional description providing more context
 * @param threadContext - Optional context from the thread
 * @returns A structured ThreadPlan with steps, confidence level, and optional questions
 */
export async function generateThreadPlan(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): Promise<ThreadPlan> {
	try {
		const model = getModel("anthropic" as any, "claude-sonnet-4-20250514" as any);
		const userPrompt = buildUserPrompt(
			taskTitle,
			taskDescription,
			threadContext,
		);

		const resourceLoader = new DefaultResourceLoader({
			noExtensions: true,
			noSkills: true,
			noPromptTemplates: true,
			noThemes: true,
			systemPrompt: PLAN_GENERATION_SYSTEM_PROMPT,
		});

		const { session } = await createAgentSession({
			authStorage: getAuthStorage(),
			modelRegistry: getModelRegistry(),
			model,
			tools: [], // No tools needed for plan generation
			customTools: [],
			resourceLoader,
		});

		// Collect the response text
		let responseText = "";
		session.subscribe((event: any) => {
			if (
				event.type === "message_update" &&
				event.assistantMessageEvent?.type === "text_delta"
			) {
				responseText += event.assistantMessageEvent.delta;
			}
		});

		await session.prompt(userPrompt);

		responseText = responseText.trim();

		// Parse JSON from response - handle markdown code blocks
		let jsonText = responseText;
		const jsonMatch = responseText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
		if (jsonMatch) {
			jsonText = jsonMatch[1].trim();
		}

		const parsed = JSON.parse(jsonText);

		// Validate structure
		if (!parsed.steps || !Array.isArray(parsed.steps)) {
			throw new Error("Invalid plan structure: missing steps array");
		}

		// Ensure all steps have required fields
		for (const step of parsed.steps) {
			if (!step.id) step.id = `step-${parsed.steps.indexOf(step) + 1}`;
			if (!step.title) step.title = "Untitled step";
			if (!step.status) step.status = "pending";
		}

		if (!parsed.confidence) parsed.confidence = "medium";

		return parsed as ThreadPlan;
	} catch (error) {
		console.error("[plan-generator] Failed to generate plan:", error);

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
