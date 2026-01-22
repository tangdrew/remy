/**
 * Title Generator - Generates concise thread titles from first user message
 *
 * Uses Claude Haiku for fast, cost-effective title generation.
 * Respects the AGENT_HARNESS environment variable to use either:
 * - Vercel AI SDK (requires ANTHROPIC_API_KEY)
 * - Claude Code SDK (uses OAuth via Claude CLI)
 *
 * Falls back to "New Conversation" on any failure.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { generateText } from "ai";
import type { HarnessType } from "./harness/types";

const TITLE_PROMPT_PREFIX = `Generate a brief, descriptive title (3-6 words) for a conversation that starts with the following message. Return ONLY the title, no quotes or extra text.

Message: `;

/**
 * Generate title using Vercel AI SDK (requires ANTHROPIC_API_KEY)
 */
async function generateWithVercel(firstMessage: string): Promise<string> {
	const anthropic = createAnthropic({
		apiKey: process.env.ANTHROPIC_API_KEY,
	});
	const model = anthropic("claude-haiku-4-5-20251001");

	const result = await generateText({
		model,
		prompt: TITLE_PROMPT_PREFIX + firstMessage,
	});

	return result.text.trim();
}

/**
 * Generate title using Claude Code SDK (uses OAuth via Claude CLI)
 */
async function generateWithClaudeCode(firstMessage: string): Promise<string> {
	const queryIterator = query({
		prompt: TITLE_PROMPT_PREFIX + firstMessage,
		options: {
			// Use Haiku for fast, cheap title generation
			model: "claude-haiku-4-5-20251001",
			// No tools needed for simple text generation
			allowedTools: [],
			// Single turn - we just need one response
			maxTurns: 1,
			// Use plan mode to avoid any tool execution
			permissionMode: "plan",
			// Don't load any settings files
			settingSources: [],
			// Use the system Claude Code executable
			pathToClaudeCodeExecutable:
				process.env.CLAUDE_CODE_EXECUTABLE ||
				`${process.env.HOME}/.claude/local/claude`,
		},
	});

	// Collect text from the response
	let title = "";
	for await (const message of queryIterator) {
		if (message.type === "assistant") {
			for (const block of message.message.content) {
				if (block.type === "text") {
					title += block.text;
				}
			}
		}
	}

	return title.trim();
}

/**
 * Generates a concise thread title based on the first user message
 *
 * Uses the Haiku model to generate a 3-6 word title that captures
 * the essence of the conversation. Respects AGENT_HARNESS env var
 * to use the same authentication method as the main agent.
 *
 * @param firstMessage - The user's first message in the thread
 * @returns A generated title, or "New Conversation" if generation fails
 */
export async function generateThreadTitle(
	firstMessage: string,
): Promise<string> {
	// Use the same harness type as the main agent
	const harnessType = (process.env.AGENT_HARNESS ||
		"claude-code") as HarnessType;

	try {
		let title: string;

		if (harnessType === "vercel") {
			title = await generateWithVercel(firstMessage);
		} else {
			title = await generateWithClaudeCode(firstMessage);
		}

		// Validate title isn't empty
		if (!title) {
			console.warn("[title-generator] Generated empty title, using fallback");
			return "New Conversation";
		}

		return title;
	} catch (error) {
		// Log error but don't throw - graceful degradation
		console.error("[title-generator] Failed to generate title:", error);
		return "New Conversation";
	}
}
