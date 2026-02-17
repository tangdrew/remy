/**
 * Plan Markdown Utilities
 *
 * Parse and convert between legacy structured plans and markdown plans.
 * GFM checkboxes (`- [ ]` / `- [x]`) are used for progress tracking.
 */

import type { PlanData, ThreadPlan } from "@/types/thread";
import { isMarkdownPlan, isLegacyPlan } from "@/types/thread";

export interface PlanProgressItem {
	text: string;
	checked: boolean;
	line: number;
}

export interface PlanProgress {
	total: number;
	completed: number;
	items: PlanProgressItem[];
}

/**
 * Parse GFM checkboxes from markdown to extract progress info
 */
export function parsePlanProgress(markdown: string): PlanProgress {
	const items: PlanProgressItem[] = [];
	const lines = markdown.split("\n");

	for (let i = 0; i < lines.length; i++) {
		const match = lines[i].match(/^(\s*)-\s+\[([ xX])\]\s+(.*)/);
		if (match) {
			items.push({
				text: match[3].trim(),
				checked: match[2].toLowerCase() === "x",
				line: i,
			});
		}
	}

	return {
		total: items.length,
		completed: items.filter((item) => item.checked).length,
		items,
	};
}

/**
 * Convert a PlanData (legacy or markdown) to a markdown string
 */
export function getPlanMarkdown(plan: PlanData): string {
	if (isMarkdownPlan(plan)) {
		return plan.markdown;
	}

	if (isLegacyPlan(plan)) {
		return convertLegacyPlanToMarkdown(plan);
	}

	return "";
}

/**
 * Convert a legacy ThreadPlan to markdown format
 */
function convertLegacyPlanToMarkdown(plan: ThreadPlan): string {
	const lines: string[] = [];

	for (const step of plan.steps) {
		const checked = step.status === "completed" ? "x" : " ";
		let line = `- [${checked}] ${step.title}`;
		if (step.description) {
			line += `: ${step.description}`;
		}
		lines.push(line);
	}

	if (plan.questions && plan.questions.length > 0) {
		lines.push("");
		lines.push("## Questions");
		lines.push("");
		for (const question of plan.questions) {
			lines.push(`- ${question}`);
		}
	}

	return lines.join("\n");
}

/**
 * Check if the markdown contains a ## Questions section
 */
export function hasQuestionsSection(markdown: string): boolean {
	return /^##\s+Questions/m.test(markdown);
}

/**
 * Extract the content of the ## Questions section
 */
export function getQuestionsSection(markdown: string): string | null {
	const match = markdown.match(/^##\s+Questions\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
	if (!match) return null;
	return match[1].trim() || null;
}
