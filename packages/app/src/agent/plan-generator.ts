/**
 * Plan Generator - Generates markdown-based plans from task context
 *
 * Uses Pi AI's complete() for a direct LLM call to generate execution plans
 * as markdown with GFM checkboxes. Does NOT use createAgentSession since the
 * agent framework injects its own coding system prompt.
 */

import { complete } from "@mariozechner/pi-ai";
import type { MarkdownPlan } from "@/types/thread";
import { getPiModel, getPiApiKey } from "@/pi";

const PLAN_GENERATION_SYSTEM_PROMPT = `You are a task planning assistant. Your job is to analyze a task and break it down into concrete, actionable steps.

When generating a plan:
1. Break the task into logical, sequential steps
2. Make each step clear and actionable
3. Use GFM checkbox syntax for each step: - [ ] Step description
4. Keep steps focused and atomic - each step should represent a distinct piece of work
5. If the task is a single, simple action, you may have just one step

If you have significant questions or uncertainties about the task, add a ## Questions section at the end with your questions as bullet points.

IMPORTANT: Respond with ONLY the plan in markdown format. No preamble, no explanation. Just the checkbox list and optional questions section.

Example output:
- [ ] First step description
- [ ] Second step description
- [ ] Third step description

## Questions

- What specific format should the output be in?
- Should this handle edge case X?`;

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
 * Generates a MarkdownPlan for a given task
 *
 * Uses Pi with Sonnet to generate a markdown execution plan with GFM checkboxes.
 */
export async function generateThreadPlan(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): Promise<MarkdownPlan> {
	try {
		const model = await getPiModel();
		const apiKey = await getPiApiKey(model);
		const userPrompt = buildUserPrompt(
			taskTitle,
			taskDescription,
			threadContext,
		);

		const response = await complete(
			model,
			{
				systemPrompt: PLAN_GENERATION_SYSTEM_PROMPT,
				messages: [
					{
						role: "user",
						content: userPrompt,
						timestamp: Date.now(),
					},
				],
			},
			{ apiKey },
		);

		// Check for API errors (Pi's complete() resolves rather than rejects on errors)
		if (response.stopReason === "error" || response.errorMessage) {
			console.error(
				"[plan-generator] LLM returned error:",
				response.errorMessage || response.stopReason,
			);
			return { markdown: `- [ ] ${taskTitle}` };
		}

		// Extract text from response content
		let responseText = "";
		for (const block of response.content) {
			if (block.type === "text") {
				responseText += block.text;
			}
		}
		responseText = responseText.trim();

		// Strip code fences if present
		const fenceMatch = responseText.match(
			/^```(?:markdown)?\s*\n?([\s\S]*?)\n?\s*```$/,
		);
		if (fenceMatch) {
			responseText = fenceMatch[1].trim();
		}

		if (!responseText) {
			console.error(
				"[plan-generator] LLM returned empty text content. Stop reason:",
				response.stopReason,
				"Content blocks:",
				response.content.length,
			);
			return { markdown: `- [ ] ${taskTitle}` };
		}

		return { markdown: responseText };
	} catch (error) {
		console.error("[plan-generator] Failed to generate plan:", error);

		return {
			markdown: `- [ ] ${taskTitle}`,
		};
	}
}
