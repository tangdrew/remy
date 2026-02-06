/**
 * Title Generator - Generates concise thread titles from first user message
 *
 * Uses Pi runtime for LLM calls, defaulting to a fast model (Haiku)
 * for cost-effective title generation.
 *
 * Falls back to "New Conversation" on any failure.
 */

import { createAgentSession, DefaultResourceLoader } from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";
import { getAuthStorage, getModelRegistry } from "@/pi";

const TITLE_PROMPT = `Generate a brief, descriptive title (3-6 words) for a conversation that starts with the following message. Return ONLY the title, no quotes or extra text.

Message: `;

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
		const model = getModel("anthropic" as any, "claude-haiku-4-5-20251001" as any);

		const resourceLoader = new DefaultResourceLoader({
			noExtensions: true,
			noSkills: true,
			noPromptTemplates: true,
			noThemes: true,
			systemPrompt: TITLE_PROMPT,
		});

		const { session } = await createAgentSession({
			authStorage: getAuthStorage(),
			modelRegistry: getModelRegistry(),
			model,
			tools: [], // No tools needed for title generation
			customTools: [],
			resourceLoader,
		});

		// Collect the response text
		let title = "";
		session.subscribe((event: any) => {
			if (
				event.type === "message_update" &&
				event.assistantMessageEvent?.type === "text_delta"
			) {
				title += event.assistantMessageEvent.delta;
			}
		});

		await session.prompt(TITLE_PROMPT + firstMessage);

		title = title.trim();

		if (!title) {
			console.warn("[title-generator] Generated empty title, using fallback");
			return "New Conversation";
		}

		return title;
	} catch (error) {
		console.error("[title-generator] Failed to generate title:", error);
		return "New Conversation";
	}
}
