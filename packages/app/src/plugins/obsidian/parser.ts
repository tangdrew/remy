/**
 * Markdown Task Parser
 *
 * Parses tasks from Obsidian markdown files using checkbox syntax.
 * Supports:
 * - Basic checkboxes: - [ ], - [x], - [-]
 * - Emoji-based dates: 🗓️ (due), ⏳ (scheduled), ➕ (created), ✅ (completed)
 * - Dataview-style metadata: [priority:: high]
 * - Tags: #tag-name
 * - Block IDs: ^block-id
 */

import type { ParsedTask } from "./types";

// Regex patterns for task parsing
const PATTERNS = {
	/** Task line: captures indent, checkbox state, and content */
	TASK_LINE: /^(\s*)- \[(.)\]\s*(.*)$/,
	/** Due date emoji format */
	DUE_DATE: /🗓️\s*(\d{4}-\d{2}-\d{2})/,
	/** Scheduled date emoji format */
	SCHEDULED_DATE: /⏳\s*(\d{4}-\d{2}-\d{2})/,
	/** Created date emoji format */
	CREATED_DATE: /➕\s*(\d{4}-\d{2}-\d{2})/,
	/** Completion date emoji format */
	COMPLETION_DATE: /✅\s*(\d{4}-\d{2}-\d{2})/,
	/** Dataview priority field */
	PRIORITY: /\[priority::\s*(low|medium|high|urgent)\]/i,
	/** Dataview project field */
	PROJECT: /\[project::\s*([^\]]+)\]/i,
	/** Tags (hashtag format) */
	TAGS: /#([\w-]+)/g,
	/** Block ID at end of line */
	BLOCK_ID: /\s*\^([\w-]+)$/,
	/** Markdown heading for section detection */
	HEADING: /^(#{1,6})\s+(.+)$/,
};

/**
 * Map checkbox character to task status
 */
function parseCheckboxStatus(char: string): "pending" | "done" | "cancelled" {
	switch (char.toLowerCase()) {
		case "x":
			return "done";
		case "-":
			return "cancelled";
		default:
			return "pending";
	}
}

/**
 * Parse a date string (YYYY-MM-DD) into a Date object
 */
function parseDate(dateStr: string): Date | null {
	const date = new Date(dateStr);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Extract metadata from task text
 */
function extractMetadata(text: string): {
	priority: "low" | "medium" | "high" | "urgent" | null;
	tags: string[];
	project: string | null;
} {
	// Extract priority
	const priorityMatch = text.match(PATTERNS.PRIORITY);
	const priority = priorityMatch
		? (priorityMatch[1].toLowerCase() as "low" | "medium" | "high" | "urgent")
		: null;

	// Extract project
	const projectMatch = text.match(PATTERNS.PROJECT);
	const project = projectMatch ? projectMatch[1].trim() : null;

	// Extract tags
	const tags: string[] = [];
	let tagMatch: RegExpExecArray | null;
	const tagRegex = new RegExp(PATTERNS.TAGS.source, "g");
	while ((tagMatch = tagRegex.exec(text)) !== null) {
		tags.push(tagMatch[1]);
	}

	return { priority, tags, project };
}

/**
 * Extract dates from task text
 */
function extractDates(text: string): {
	due: Date | null;
	scheduled: Date | null;
	created: Date | null;
	completed: Date | null;
} {
	const dueMatch = text.match(PATTERNS.DUE_DATE);
	const scheduledMatch = text.match(PATTERNS.SCHEDULED_DATE);
	const createdMatch = text.match(PATTERNS.CREATED_DATE);
	const completedMatch = text.match(PATTERNS.COMPLETION_DATE);

	return {
		due: dueMatch ? parseDate(dueMatch[1]) : null,
		scheduled: scheduledMatch ? parseDate(scheduledMatch[1]) : null,
		created: createdMatch ? parseDate(createdMatch[1]) : null,
		completed: completedMatch ? parseDate(completedMatch[1]) : null,
	};
}

/**
 * Clean task title by removing metadata markers
 */
function cleanTitle(text: string): string {
	return (
		text
			// Remove date emojis and dates
			.replace(/🗓️\s*\d{4}-\d{2}-\d{2}/g, "")
			.replace(/⏳\s*\d{4}-\d{2}-\d{2}/g, "")
			.replace(/➕\s*\d{4}-\d{2}-\d{2}/g, "")
			.replace(/✅\s*\d{4}-\d{2}-\d{2}/g, "")
			// Remove dataview fields
			.replace(/\[priority::\s*[^\]]+\]/gi, "")
			.replace(/\[project::\s*[^\]]+\]/gi, "")
			// Remove block ID
			.replace(/\s*\^[\w-]+$/, "")
			// Clean up extra whitespace
			.replace(/\s+/g, " ")
			.trim()
	);
}

/**
 * Parse a single line as a task
 *
 * @param line - The line content
 * @param lineNum - Line number (1-indexed)
 * @param filePath - Relative path within vault
 * @param currentSection - Current section heading (if any)
 * @returns ParsedTask if line is a task, null otherwise
 */
export function parseLine(
	line: string,
	lineNum: number,
	filePath: string,
	currentSection: string | null = null,
): ParsedTask | null {
	const match = line.match(PATTERNS.TASK_LINE);
	if (!match) return null;

	const [, , checkboxChar, content] = match;
	const status = parseCheckboxStatus(checkboxChar);
	const dates = extractDates(content);
	const metadata = extractMetadata(content);

	// Extract block ID
	const blockIdMatch = content.match(PATTERNS.BLOCK_ID);
	const blockId = blockIdMatch ? blockIdMatch[1] : null;

	// Clean title
	const title = cleanTitle(content);
	if (!title) return null; // Skip empty tasks

	return {
		id: `${filePath}:${lineNum}`,
		title,
		description: null, // Will be populated by parseFile if there are sub-items
		status,
		source: {
			filePath,
			line: lineNum,
			lineCount: 1,
			section: currentSection,
			blockId,
			rawText: line,
		},
		dates,
		metadata,
	};
}

/**
 * Parse all tasks from a file
 *
 * @param filePath - Relative path within vault
 * @param content - File content
 * @returns Array of parsed tasks
 */
export function parseFile(filePath: string, content: string): ParsedTask[] {
	const lines = content.split("\n");
	const tasks: ParsedTask[] = [];
	let currentSection: string | null = null;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const lineNum = i + 1; // 1-indexed

		// Track current section heading
		const headingMatch = line.match(PATTERNS.HEADING);
		if (headingMatch) {
			currentSection = headingMatch[2].trim();
			continue;
		}

		// Try to parse as task
		const task = parseLine(line, lineNum, filePath, currentSection);
		if (task) {
			// Check for description in following indented lines
			const description = collectDescription(lines, i + 1);
			if (description) {
				task.description = description.text;
				task.source.lineCount = 1 + description.lineCount;
			}
			tasks.push(task);
		}
	}

	return tasks;
}

/**
 * Collect description from indented lines following a task
 */
function collectDescription(
	lines: string[],
	startIndex: number,
): { text: string; lineCount: number } | null {
	const descriptionLines: string[] = [];
	let i = startIndex;

	while (i < lines.length) {
		const line = lines[i];
		// Check if line is indented (continuation) and not a task
		if (/^\s{2,}/.test(line) && !PATTERNS.TASK_LINE.test(line)) {
			descriptionLines.push(line.trim());
			i++;
		} else {
			break;
		}
	}

	if (descriptionLines.length === 0) return null;

	return {
		text: descriptionLines.join("\n"),
		lineCount: descriptionLines.length,
	};
}

/**
 * MarkdownTaskParser class for stateful parsing
 */
export class MarkdownTaskParser {
	/**
	 * Parse tasks from file content
	 */
	parseFile(filePath: string, content: string): ParsedTask[] {
		return parseFile(filePath, content);
	}

	/**
	 * Parse a single line
	 */
	parseLine(
		line: string,
		lineNum: number,
		filePath: string,
		section?: string | null,
	): ParsedTask | null {
		return parseLine(line, lineNum, filePath, section ?? null);
	}
}

// Export singleton instance
export const taskParser = new MarkdownTaskParser();
