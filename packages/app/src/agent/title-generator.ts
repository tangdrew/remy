/**
 * Title Generator - Generates concise thread titles from first user message
 *
 * Uses Claude Haiku for fast, cost-effective title generation.
 * Falls back to "New Conversation" on any failure.
 */

import { generateText } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";

/**
 * Generates a concise thread title based on the first user message
 *
 * Uses the Haiku model to generate a 3-6 word title that captures
 * the essence of the conversation.
 *
 * @param firstMessage - The user's first message in the thread
 * @returns A generated title, or "New Conversation" if generation fails
 */
export async function generateThreadTitle(
	firstMessage: string,
): Promise<string> {
	try {
		// Use Haiku for fast, cost-effective title generation
		const anthropic = createAnthropic({
			apiKey: process.env.ANTHROPIC_API_KEY,
		});
		const model = anthropic("claude-haiku-4-5-20251001");

		// Generate title using AI SDK's generateText (non-streaming)
		const result = await generateText({
			model,
			prompt: `Generate a brief, descriptive title (3-6 words) for a conversation that starts with the following message. Return ONLY the title, no quotes or extra text.

Message: ${firstMessage}`,
		});

		// Extract and clean the generated title
		const title = result.text.trim();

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
