/**
 * Obsidian Write-Back Module
 *
 * Handles writing task status changes back to Obsidian markdown files.
 * Includes sync loop prevention to avoid infinite update cycles.
 */

import { readFile, writeFile, access, constants } from "fs/promises";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { tasks } from "@/db/schema";
import { resolveVaultPath } from "./config";
import type { ObsidianConfig } from "./types";

/**
 * Regex to match checkbox in task line
 */
const CHECKBOX_PATTERN = /^(\s*- \[)(.)\]/;

export class ObsidianWriteBack {
	private config: ObsidianConfig;
	/** Set of files with pending writes (to prevent sync loops) */
	private pendingWrites = new Set<string>();
	/** Map of file paths to their write timestamps */
	private writeTimestamps = new Map<string, number>();

	constructor(config: ObsidianConfig) {
		this.config = config;
	}

	/**
	 * Check if a file has a pending write
	 * Used by file watcher to skip re-syncing our own changes
	 */
	hasPendingWrite(filePath: string): boolean {
		return this.pendingWrites.has(filePath);
	}

	/**
	 * Clear pending write flag after sync processes it
	 */
	clearPendingWrite(filePath: string): void {
		this.pendingWrites.delete(filePath);
	}

	/**
	 * Check if file was recently written by us
	 * Grace period to avoid race conditions
	 */
	wasRecentlyWritten(filePath: string, graceMs = 1000): boolean {
		const timestamp = this.writeTimestamps.get(filePath);
		if (!timestamp) return false;
		return Date.now() - timestamp < graceMs;
	}

	/**
	 * Get the checkbox character for a status
	 */
	private getCheckboxChar(status: "done" | "cancelled"): string {
		return status === "done" ? "x" : "-";
	}

	/**
	 * Write task status back to markdown file
	 *
	 * @param filePath - Relative path within vault
	 * @param lineNumber - Line number (1-indexed)
	 * @param newStatus - New status to write
	 * @returns true if successful, false otherwise
	 */
	async writeBackStatus(
		filePath: string,
		lineNumber: number,
		newStatus: "done" | "cancelled",
	): Promise<boolean> {
		if (!this.config.taskSync?.writeBackEnabled) {
			console.log(
				"[obsidian/write-back] Write-back disabled, skipping",
			);
			return false;
		}

		const fullPath = resolveVaultPath(this.config, filePath);

		try {
			// Check if file exists
			try {
				await access(fullPath, constants.R_OK);
			} catch {
				console.warn(
					`[obsidian/write-back] File not found: ${filePath}`,
				);
				return false;
			}

			const content = await readFile(fullPath, "utf-8");
			const lines = content.split("\n");
			const lineIndex = lineNumber - 1;

			if (lineIndex < 0 || lineIndex >= lines.length) {
				console.warn(
					`[obsidian/write-back] Line ${lineNumber} out of bounds in ${filePath}`,
				);
				return false;
			}

			const line = lines[lineIndex];
			const match = line.match(CHECKBOX_PATTERN);

			if (!match) {
				console.warn(
					`[obsidian/write-back] Line ${lineNumber} is not a task: ${line}`,
				);
				return false;
			}

			const newChar = this.getCheckboxChar(newStatus);
			const currentChar = match[2];

			// Skip if already the correct status
			if (currentChar === newChar) {
				console.log(
					`[obsidian/write-back] Task already has status ${newStatus}`,
				);
				return true;
			}

			// Replace checkbox character
			const newLine = line.replace(CHECKBOX_PATTERN, `$1${newChar}]`);
			lines[lineIndex] = newLine;

			// Mark as pending write before actual write
			this.pendingWrites.add(filePath);
			this.writeTimestamps.set(filePath, Date.now());

			// Write file
			await writeFile(fullPath, lines.join("\n"));

			console.log(
				`[obsidian/write-back] Updated ${filePath}:${lineNumber} to ${newStatus}`,
			);

			return true;
		} catch (error) {
			console.error(
				"[obsidian/write-back] Failed to write:",
				error instanceof Error ? error.message : error,
			);
			// Clean up pending state on error
			this.pendingWrites.delete(filePath);
			return false;
		}
	}

	/**
	 * Write back status and update sync timestamp in database
	 */
	async writeBackAndUpdateDb(
		taskId: string,
		filePath: string,
		lineNumber: number,
		newStatus: "done" | "cancelled",
	): Promise<boolean> {
		const success = await this.writeBackStatus(filePath, lineNumber, newStatus);

		if (success) {
			// Update the sync timestamp so we know this was synced
			const db = getDb();
			await db
				.update(tasks)
				.set({
					obsidian_synced_at: new Date().toISOString(),
				})
				.where(eq(tasks.id, taskId));
		}

		return success;
	}

	/**
	 * Process all pending write-backs
	 *
	 * @param tasksToWriteBack - Tasks that need their status written back
	 * @returns Number of successful write-backs
	 */
	async processWriteBacks(
		tasksToWriteBack: Array<{
			id: string;
			obsidian_file: string;
			obsidian_line: number;
			status: string;
		}>,
	): Promise<number> {
		let successCount = 0;

		for (const task of tasksToWriteBack) {
			if (!task.obsidian_file || !task.obsidian_line) continue;
			if (!["done", "cancelled"].includes(task.status ?? "")) continue;

			const success = await this.writeBackAndUpdateDb(
				task.id,
				task.obsidian_file,
				task.obsidian_line,
				task.status as "done" | "cancelled",
			);

			if (success) successCount++;
		}

		return successCount;
	}
}
