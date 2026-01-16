/**
 * Obsidian Plugin
 *
 * Main entry point for the Obsidian vault integration.
 * Provides bidirectional task synchronization with file watching.
 */

import { type FSWatcher, watch } from "fs";
import { loadObsidianConfig } from "./config";
import { ObsidianSyncEngine } from "./sync-engine";
import type { ObsidianConfig, PluginState, SyncResult } from "./types";
import { ObsidianWriteBack } from "./write-back";

// Re-export for convenience
export { loadObsidianConfig } from "./config";
export { parseFile, parseLine, taskParser } from "./parser";
export { ObsidianSyncEngine } from "./sync-engine";
export type * from "./types";
export { ObsidianWriteBack } from "./write-back";

export class ObsidianPlugin {
	readonly config: ObsidianConfig;
	readonly syncEngine: ObsidianSyncEngine;
	readonly writeBack: ObsidianWriteBack;

	private watcher: FSWatcher | null = null;
	private state: PluginState = {
		watching: false,
		lastSyncAt: null,
		syncInProgress: false,
		changedFiles: new Set(),
	};
	private debounceTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(config: ObsidianConfig) {
		this.config = config;
		this.syncEngine = new ObsidianSyncEngine(config);
		this.writeBack = new ObsidianWriteBack(config);
	}

	/**
	 * Start the plugin - initial sync and file watching
	 */
	async start(): Promise<void> {
		if (!this.config.taskSync?.enabled) {
			console.log("[obsidian] Task sync disabled, skipping start");
			return;
		}

		console.log(
			`[obsidian] Starting plugin for vault: ${this.config.vaultPath}`,
		);

		// Perform initial full sync
		try {
			const result = await this.syncEngine.fullSync();
			this.state.lastSyncAt = new Date();
			console.log(
				`[obsidian] Initial sync complete: ${result.created} created, ${result.updated} updated`,
			);
		} catch (error) {
			console.error(
				"[obsidian] Initial sync failed:",
				error instanceof Error ? error.message : error,
			);
		}

		// Start file watcher
		this.startWatcher();
	}

	/**
	 * Stop the plugin - cleanup watcher
	 */
	stop(): void {
		if (this.watcher) {
			this.watcher.close();
			this.watcher = null;
		}
		if (this.debounceTimer) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.state.watching = false;
		console.log("[obsidian] Plugin stopped");
	}

	/**
	 * Start file watcher for the vault
	 */
	private startWatcher(): void {
		try {
			this.watcher = watch(
				this.config.vaultPath,
				{ recursive: true },
				(eventType, filename) => {
					if (filename) {
						this.handleFileChange(eventType, filename);
					}
				},
			);

			this.state.watching = true;
			console.log(`[obsidian] Watching vault: ${this.config.vaultPath}`);
		} catch (error) {
			console.error(
				"[obsidian] Failed to start watcher:",
				error instanceof Error ? error.message : error,
			);
		}
	}

	/**
	 * Handle file change events
	 */
	private handleFileChange(_eventType: string, filename: string): void {
		// Only process .md files
		if (!filename.endsWith(".md")) return;

		// Check if file matches watch patterns
		if (!this.syncEngine.shouldWatchFile(filename)) return;

		// Check if this is our own write-back
		if (this.writeBack.hasPendingWrite(filename)) {
			this.writeBack.clearPendingWrite(filename);
			return;
		}

		// Check for recent write (race condition prevention)
		if (this.writeBack.wasRecentlyWritten(filename)) {
			return;
		}

		// Add to changed files set
		this.state.changedFiles.add(filename);

		// Schedule debounced sync
		this.scheduleSync();
	}

	/**
	 * Schedule a debounced sync
	 */
	private scheduleSync(): void {
		if (this.debounceTimer) {
			clearTimeout(this.debounceTimer);
		}

		const debounceMs = this.config.taskSync?.debounceMs ?? 2000;

		this.debounceTimer = setTimeout(async () => {
			await this.runScheduledSync();
		}, debounceMs);
	}

	/**
	 * Run the scheduled sync
	 */
	private async runScheduledSync(): Promise<void> {
		// Rate limit check
		const now = Date.now();
		const minInterval = this.config.taskSync?.minIntervalMs ?? 10000;

		if (this.state.lastSyncAt) {
			const elapsed = now - this.state.lastSyncAt.getTime();
			if (elapsed < minInterval) {
				// Reschedule
				this.scheduleSync();
				return;
			}
		}

		// Prevent concurrent syncs
		if (this.state.syncInProgress) {
			this.scheduleSync();
			return;
		}

		// Get files to sync
		const files = Array.from(this.state.changedFiles);
		this.state.changedFiles.clear();

		if (files.length === 0) return;

		this.state.syncInProgress = true;

		try {
			const result = await this.syncEngine.incrementalSync(files);
			this.state.lastSyncAt = new Date();

			console.log(
				`[obsidian] Synced ${result.filesProcessed} files: ${result.created} created, ${result.updated} updated`,
			);
		} catch (error) {
			console.error(
				"[obsidian] Incremental sync failed:",
				error instanceof Error ? error.message : error,
			);
		} finally {
			this.state.syncInProgress = false;
		}
	}

	/**
	 * Manually trigger a full sync
	 */
	async fullSync(): Promise<SyncResult> {
		return this.syncEngine.fullSync();
	}

	/**
	 * Process write-backs for completed tasks
	 */
	async processWriteBacks(): Promise<number> {
		const tasksToWriteBack = await this.syncEngine.getTasksForWriteBack();
		return this.writeBack.processWriteBacks(
			tasksToWriteBack.map((t) => ({
				id: t.id,
				obsidian_file: t.obsidian_file ?? "",
				obsidian_line: t.obsidian_line ?? 0,
				status: t.status ?? "",
			})),
		);
	}

	/**
	 * Get current plugin state
	 */
	getState(): Readonly<PluginState> {
		return { ...this.state };
	}

	/**
	 * Check if plugin is actively watching
	 */
	isWatching(): boolean {
		return this.state.watching;
	}
}

// Singleton instance (initialized on startup)
let _plugin: ObsidianPlugin | null = null;

/**
 * Get the global Obsidian plugin instance
 */
export function getObsidianPlugin(): ObsidianPlugin | null {
	return _plugin;
}

/**
 * Initialize the Obsidian plugin
 *
 * Should be called once during server startup.
 */
export async function initializeObsidianPlugin(
	baseDir?: string,
): Promise<ObsidianPlugin | null> {
	if (_plugin) {
		console.warn("[obsidian] Plugin already initialized");
		return _plugin;
	}

	const config = await loadObsidianConfig(baseDir);
	if (!config) {
		console.log("[obsidian] No valid config found, plugin disabled");
		return null;
	}

	_plugin = new ObsidianPlugin(config);
	await _plugin.start();

	return _plugin;
}

/**
 * Shutdown the Obsidian plugin
 */
export function shutdownObsidianPlugin(): void {
	if (_plugin) {
		_plugin.stop();
		_plugin = null;
	}
}
