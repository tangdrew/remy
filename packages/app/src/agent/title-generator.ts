/**
 * Title Generator - Generates concise thread titles from first user message
 *
 * Uses Pi AI's complete() for a direct LLM call, defaulting to a fast model
 * (Haiku) for cost-effective title generation.
 *
 * Does NOT use createAgentSession since the agent framework injects its own
 * coding system prompt which interferes with simple text generation.
 *
 * Falls back to "New Conversation" on any failure.
 */

import { complete, getModel } from "@mariozechner/pi-ai";
import { getPiApiKey } from "@/pi";

const TITLE_SYSTEM_PROMPT =
	"Generate a brief, descriptive title (3-6 words) for a conversation that starts with the following message. Return ONLY the title, no quotes or extra text.";

/**
 * Generates a concise thread title based on the first user message
 *
 * Uses a fast model (Haiku) via Pi for speed and cost efficiency.
 *
 * @param firstMessage - The user's first message in the thread
 * @returns A generated title, or "New Conversation" if generation fails
 */
export async function generateThreadTitle(
	firstMessage: string,
): Promise<string> {
	try {
		// Use Haiku for fast, cheap title generation
		const model = getModel(
			"anthropic" as any,
			"claude-haiku-4-5-20251001" as any,
		);
		const apiKey = await getPiApiKey(model);

		const response = await complete(
			model,
			{
				systemPrompt: TITLE_SYSTEM_PROMPT,
				messages: [
					{
						role: "user",
						content: firstMessage,
						timestamp: Date.now(),
					},
				],
			},
			{ apiKey },
		);

		// Check for API errors (Pi's complete() resolves rather than rejects on errors)
		if (response.stopReason === "error" || response.errorMessage) {
			console.error(
				"[title-generator] LLM returned error:",
				response.errorMessage || response.stopReason,
			);
			return "New Conversation";
		}

		let title = "";
		for (const block of response.content) {
			if (block.type === "text") {
				title += block.text;
			}
		}
		title = title.trim();

		if (!title) {
			console.warn(
				"[title-generator] Generated empty title, using fallback",
			);
			return "New Conversation";
		}

		return title;
	} catch (error) {
		console.error("[title-generator] Failed to generate title:", error);
		return "New Conversation";
	}
}
