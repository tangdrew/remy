/**
 * Plan Generator - Generates structured ThreadPlan from task context
 *
 * Uses Claude with structured output to generate an execution plan
 * for a given task, including step breakdown and confidence assessment.
 *
 * Respects the AGENT_HARNESS environment variable to use either:
 * - Vercel AI SDK (requires ANTHROPIC_API_KEY)
 * - Claude Code SDK (uses OAuth via Claude CLI)
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { generateObject } from "ai";
import { z } from "zod";
import type { ThreadPlan } from "@/types/thread";
import type { HarnessType } from "./harness/types";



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
 * System prompt for plan generation (used by Vercel AI SDK)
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
If the task is a single, simple action, you may have just one step.`;

/**
 * JSON Schema for ThreadPlan - for Claude Code SDK's structured output
 * Note: We define this manually rather than using toJSONSchema() because
 * the SDK expects a plain JSON Schema without the $schema meta field
 */
const ThreadPlanJsonSchema = {
	type: "object",
	properties: {
		steps: {
			type: "array",
			items: {
				type: "object",
				properties: {
					id: {
						type: "string",
						description: "Unique identifier for the step (e.g., step-1, step-2)",
					},
					title: {
						type: "string",
						description: "Brief, actionable title for the step",
					},
					description: {
						type: "string",
						description: "Detailed description of what this step involves",
					},
					status: {
						type: "string",
						enum: ["pending", "running", "completed", "failed"],
						description: "Current status of the step (always 'pending' for new plans)",
					},
				},
				required: ["id", "title", "status"],
			},
		},
		confidence: {
			type: "string",
			enum: ["high", "medium", "low"],
			description: "Confidence level in the plan",
		},
		questions: {
			type: "array",
			items: { type: "string" },
			description: "Questions to ask the user if the task is unclear",
		},
	},
	required: ["steps", "confidence"],
};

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
 * Generate plan using Vercel AI SDK (requires ANTHROPIC_API_KEY)
 */
async function generateWithVercel(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): Promise<ThreadPlan> {
	const anthropic = createAnthropic({
		apiKey: process.env.ANTHROPIC_API_KEY,
	});
	const model = anthropic("claude-sonnet-4-20250514");

	const userPrompt = buildUserPrompt(taskTitle, taskDescription, threadContext);

	// Generate plan using AI SDK's generateObject with Zod schema
	const result = await generateObject({
		model,
		schema: ThreadPlanSchema,
		system: PLAN_GENERATION_SYSTEM_PROMPT,
		prompt: userPrompt,
	});

	return result.object as ThreadPlan;
}

/**
 * Generate plan using Claude Code SDK (uses OAuth via Claude CLI)
 *
 * Uses the SDK's native structured output support (outputFormat with json_schema)
 * which is equivalent to Vercel AI SDK's generateObject.
 */
async function generateWithClaudeCode(
	taskTitle: string,
	taskDescription?: string,
	threadContext?: string,
): Promise<ThreadPlan> {
	const userPrompt = buildUserPrompt(taskTitle, taskDescription, threadContext);

	console.error("[plan-generator] === STARTING PLAN GENERATION ===");
	console.error("[plan-generator] Prompt:", userPrompt);
	console.error("[plan-generator] Schema being sent:", JSON.stringify(ThreadPlanJsonSchema));

	const allMessages: unknown[] = [];

	const queryIterator = query({
		prompt: userPrompt,
		options: {
			// Use Sonnet for plan generation
			model: "claude-sonnet-4-20250514",
			// Disable ALL built-in tools - only structured output tool should remain
			tools: [],
			// Structured output uses a tool call + result, needs at least 2 turns
			maxTurns: 3,
			// Use default permission mode
			permissionMode: "default",
			// Don't load any settings files
			settingSources: [],
			// System prompt for plan generation context
			systemPrompt: PLAN_GENERATION_SYSTEM_PROMPT,
			// Use structured output - the SDK validates output matches schema
			outputFormat: {
				type: "json_schema",
				schema: ThreadPlanJsonSchema,
			},
			// Use the system Claude Code executable
			pathToClaudeCodeExecutable:
				process.env.CLAUDE_CODE_EXECUTABLE ||
				`${process.env.HOME}/.claude/local/claude`,
			// Capture stderr for debugging
			stderr: (data: string) => {
				console.error(`[plan-generator] STDERR: ${data}`);
			},
		},
	});

	// Iterate through messages to get the result
	try {
		for await (const message of queryIterator) {
			// Store raw message for debugging
			allMessages.push(message);
			console.error(`[plan-generator] MESSAGE: ${JSON.stringify(message).substring(0, 1000)}`);

			if (message.type === "result") {
				const structuredOutput =
					"structured_output" in message ? message.structured_output : undefined;
				const resultText = "result" in message ? (message as any).result : undefined;

				console.error(`[plan-generator] RESULT: subtype=${message.subtype}, is_error=${message.is_error}`);
				console.error(`[plan-generator] RESULT TEXT: ${resultText?.substring(0, 500)}`);
				console.error(`[plan-generator] STRUCTURED OUTPUT: ${JSON.stringify(structuredOutput)?.substring(0, 500)}`);

				if (message.subtype === "success" && structuredOutput) {
					// Validate with Zod schema and return
					const validated = ThreadPlanSchema.parse(structuredOutput);
					return validated as ThreadPlan;
				} else if (message.subtype === "error_max_structured_output_retries") {
					throw new Error(
						"Claude Code SDK could not produce valid structured output after multiple attempts",
					);
			} else if (message.subtype === "error_max_turns") {
				throw new Error(
					`Claude Code SDK hit max turns limit. Structured output tool was called; increase maxTurns. Messages: ${JSON.stringify(allMessages).substring(0, 2000)}`,
				);
			} else if (message.is_error) {
					// Handle other error cases
					const errors = "errors" in message ? (message as any).errors : [];
					throw new Error(
						`Claude Code SDK error: ${message.subtype} - ${JSON.stringify(errors)}`,
					);
				}
			}
		}
	} catch (iterError) {
		console.error("[plan-generator] Iterator error:", iterError);
		console.error("[plan-generator] Messages so far:", JSON.stringify(allMessages).substring(0, 2000));
		throw iterError;
	}

	console.error("[plan-generator] NO RESULT - All messages:", JSON.stringify(allMessages).substring(0, 2000));
	throw new Error("No result message received from Claude Code SDK");
}

/**
 * Generates a ThreadPlan for a given task
 *
 * Uses the Sonnet model to generate a structured execution plan.
 * Respects AGENT_HARNESS env var to use the same authentication
 * method as the main agent.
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
	// Use the same harness type as the main agent
	const harnessType = (process.env.AGENT_HARNESS ||
		"claude-code") as HarnessType;

	try {
		if (harnessType === "vercel") {
			return await generateWithVercel(
				taskTitle,
				taskDescription,
				threadContext,
			);
		} else {
			return await generateWithClaudeCode(
				taskTitle,
				taskDescription,
				threadContext,
			);
		}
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
