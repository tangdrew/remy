/**
 * Obsidian Sync Engine
 *
 * Handles synchronization of tasks between Obsidian vault and the database.
 * Uses checksum-based change detection to avoid unnecessary updates.
 */

import { createHash } from "crypto";
import { readFile, access, constants } from "fs/promises";
import { and, eq, isNotNull } from "drizzle-orm";
import fg from "fast-glob";
import picomatch from "picomatch";
import { getDb } from "@/db/instance";
import { tasks, type Task } from "@/db/schema";
import { resolveVaultPath } from "./config";
import { parseFile } from "./parser";
import type { ObsidianConfig, ParsedTask, SyncResult } from "./types";

/**
 * Calculate a checksum for task content
 */
function calculateChecksum(text: string): string {
	return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/**
 * Map parsed task status to database status
 * - Unchecked tasks (pending) go to inbox for triage
 * - Completed/cancelled tasks keep their status
 */
function mapStatus(status: "pending" | "done" | "cancelled"): string {
	switch (status) {
		case "pending":
			return "inbox";
		case "done":
			return "done";
		case "cancelled":
			return "cancelled";
		default:
			return "inbox";
	}
}

/**
 * Map parsed priority to database priority (numeric)
 */
function mapPriority(
	priority: "low" | "medium" | "high" | "urgent" | null,
): number | null {
	if (!priority) return null;
	const map: Record<string, number> = {
		low: 1,
		medium: 2,
		high: 3,
		urgent: 4,
	};
	return map[priority] ?? null;
}

export class ObsidianSyncEngine {
	private config: ObsidianConfig;
	private isWatchMatcher: (path: string) => boolean;
	private isIgnoreMatcher: (path: string) => boolean;

	constructor(config: ObsidianConfig) {
		this.config = config;

		// Pre-compile matchers for performance
		const watchPatterns = config.taskSync?.watchPatterns ?? ["**/*.md"];
		const ignorePatterns = config.taskSync?.ignorePatterns ?? [];

		this.isWatchMatcher = picomatch(watchPatterns);
		this.isIgnoreMatcher = ignorePatterns.length > 0
			? picomatch(ignorePatterns)
			: () => false;
	}

	/**
	 * Check if a file should be watched
	 */
	shouldWatchFile(relativePath: string): boolean {
		return this.isWatchMatcher(relativePath) && !this.isIgnoreMatcher(relativePath);
	}

	/**
	 * Get all files that match the watch patterns
	 */
	async getWatchedFiles(): Promise<string[]> {
		const watchPatterns = this.config.taskSync?.watchPatterns ?? ["**/*.md"];
		const ignorePatterns = this.config.taskSync?.ignorePatterns ?? [];

		const files = await fg(watchPatterns, {
			cwd: this.config.vaultPath,
			onlyFiles: true,
			ignore: ignorePatterns,
		});

		return files;
	}

	/**
	 * Full sync - scan all watched files
	 */
	async fullSync(): Promise<SyncResult> {
		console.log("[obsidian/sync] Starting full sync...");
		const files = await this.getWatchedFiles();
		console.log(`[obsidian/sync] Found ${files.length} files to process`);
		return this.syncFiles(files);
	}

	/**
	 * Incremental sync - process only changed files
	 */
	async incrementalSync(changedFiles: string[]): Promise<SyncResult> {
		// Filter to only watched files
		const filesToSync = changedFiles.filter((f) => this.shouldWatchFile(f));
		console.log(
			`[obsidian/sync] Incremental sync: ${filesToSync.length} files`,
		);
		return this.syncFiles(filesToSync);
	}

	/**
	 * Sync a list of files
	 */
	private async syncFiles(files: string[]): Promise<SyncResult> {
		const result: SyncResult = {
			created: 0,
			updated: 0,
			deleted: 0,
			unchanged: 0,
			filesProcessed: 0,
			errors: [],
		};

		for (const file of files) {
			try {
				await this.syncFile(file, result);
				result.filesProcessed++;
			} catch (error) {
				result.errors.push({
					file,
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}

		console.log(
			`[obsidian/sync] Sync complete: ${result.created} created, ${result.updated} updated, ${result.unchanged} unchanged, ${result.errors.length} errors`,
		);

		return result;
	}

	/**
	 * Sync a single file
	 */
	private async syncFile(
		relativePath: string,
		result: SyncResult,
	): Promise<void> {
		const fullPath = resolveVaultPath(this.config, relativePath);

		// Check if file still exists
		try {
			await access(fullPath, constants.R_OK);
		} catch {
			// File deleted - mark tasks from this file as deleted
			await this.handleDeletedFile(relativePath, result);
			return;
		}

		const content = await readFile(fullPath, "utf-8");
		const parsedTasks = parseFile(relativePath, content);

		// Get existing tasks for this file
		const db = getDb();
		const existingTasks = await db
			.select()
			.from(tasks)
			.where(eq(tasks.obsidian_file, relativePath));

		const existingByLine = new Map(
			existingTasks.map((t) => [t.obsidian_line, t]),
		);
		const processedLines = new Set<number>();

		// Process parsed tasks
		for (const task of parsedTasks) {
			processedLines.add(task.source.line);
			await this.syncTask(task, existingByLine, result);
		}

		// Handle tasks that no longer exist in the file
		for (const existing of existingTasks) {
			if (existing.obsidian_line && !processedLines.has(existing.obsidian_line)) {
				// Task was removed from file - delete from database
				await db.delete(tasks).where(eq(tasks.id, existing.id));
				result.deleted++;
			}
		}
	}

	/**
	 * Handle a deleted file - remove its tasks
	 */
	private async handleDeletedFile(
		relativePath: string,
		result: SyncResult,
	): Promise<void> {
		const db = getDb();
		const deleted = await db
			.delete(tasks)
			.where(eq(tasks.obsidian_file, relativePath))
			.returning({ id: tasks.id });

		result.deleted += deleted.length;
		console.log(
			`[obsidian/sync] Deleted ${deleted.length} tasks from removed file: ${relativePath}`,
		);
	}

	/**
	 * Sync a single task
	 */
	private async syncTask(
		task: ParsedTask,
		existingByLine: Map<number | null, Task>,
		result: SyncResult,
	): Promise<void> {
		const checksum = calculateChecksum(task.source.rawText);
		const existing = existingByLine.get(task.source.line);

		if (!existing) {
			// Create new task
			await this.createTask(task, checksum);
			result.created++;
		} else if (existing.obsidian_checksum !== checksum) {
			// Check for conflicts - if DB was updated after last sync, DB wins
			if (this.shouldObsidianWin(existing, task)) {
				await this.updateTask(existing.id, task, checksum);
				result.updated++;
			} else {
				// DB wins - will be written back
				result.unchanged++;
			}
		} else {
			result.unchanged++;
		}
	}

	/**
	 * Determine if Obsidian changes should overwrite DB
	 *
	 * Obsidian wins if:
	 * - Task is new (no existing)
	 * - DB hasn't been modified since last sync
	 */
	private shouldObsidianWin(existing: Task, parsed: ParsedTask): boolean {
		// If DB status differs and was updated after last sync, DB wins
		const dbStatus = existing.status;
		const obsidianStatus = mapStatus(parsed.status);

		if (dbStatus !== obsidianStatus) {
			const lastSync = existing.obsidian_synced_at
				? new Date(existing.obsidian_synced_at)
				: null;
			const lastUpdate = existing.updated_at
				? new Date(existing.updated_at)
				: null;

			if (lastSync && lastUpdate && lastUpdate > lastSync) {
				// DB was modified after last sync - DB wins for status
				console.log(
					`[obsidian/sync] Conflict: DB status (${dbStatus}) wins over Obsidian (${obsidianStatus}) for task ${existing.id}`,
				);
				return false;
			}
		}

		return true;
	}

	/**
	 * Create a new task in the database
	 */
	private async createTask(
		task: ParsedTask,
		checksum: string,
	): Promise<void> {
		const db = getDb();
		const now = new Date().toISOString();

		await db.insert(tasks).values({
			id: crypto.randomUUID(),
			source: "obsidian",
			source_id: task.id,
			title: task.title,
			description: task.description,
			status: mapStatus(task.status),
			priority: mapPriority(task.metadata.priority),
			due_at: task.dates.due?.toISOString() ?? null,
			scheduled_at: task.dates.scheduled?.toISOString() ?? null,
			project: task.metadata.project,
			tags: task.metadata.tags.length > 0 ? task.metadata.tags : null,
			obsidian_file: task.source.filePath,
			obsidian_line: task.source.line,
			obsidian_checksum: checksum,
			obsidian_synced_at: now,
			completed_at: task.dates.completed?.toISOString() ?? null,
			created_at: now,
			updated_at: now,
		});
	}

	/**
	 * Update an existing task in the database
	 */
	private async updateTask(
		taskId: string,
		task: ParsedTask,
		checksum: string,
	): Promise<void> {
		const db = getDb();
		const now = new Date().toISOString();

		await db
			.update(tasks)
			.set({
				title: task.title,
				description: task.description,
				status: mapStatus(task.status),
				priority: mapPriority(task.metadata.priority),
				due_at: task.dates.due?.toISOString() ?? null,
				scheduled_at: task.dates.scheduled?.toISOString() ?? null,
				project: task.metadata.project,
				tags: task.metadata.tags.length > 0 ? task.metadata.tags : null,
				obsidian_line: task.source.line,
				obsidian_checksum: checksum,
				obsidian_synced_at: now,
				completed_at: task.dates.completed?.toISOString() ?? null,
				updated_at: now,
			})
			.where(eq(tasks.id, taskId));
	}

	/**
	 * Get tasks that need to be written back to Obsidian
	 *
	 * These are tasks where:
	 * - They have obsidian_file set
	 * - Status changed to done/cancelled in DB after last sync
	 */
	async getTasksForWriteBack(): Promise<Task[]> {
		const db = getDb();

		// Get tasks with obsidian source that are completed or cancelled
		// and were updated after last sync
		const result = await db
			.select()
			.from(tasks)
			.where(
				and(
					isNotNull(tasks.obsidian_file),
					isNotNull(tasks.obsidian_line),
				),
			);

		// Filter to those that need write-back
		return result.filter((task) => {
			if (!["done", "cancelled"].includes(task.status ?? "")) return false;

			const lastSync = task.obsidian_synced_at
				? new Date(task.obsidian_synced_at)
				: null;
			const lastUpdate = task.updated_at
				? new Date(task.updated_at)
				: null;

			// If updated after sync, needs write-back
			return lastSync && lastUpdate && lastUpdate > lastSync;
		});
	}
}
