/**
 * Scheduled Functions Registration
 *
 * Registers all built-in scheduled functions and provides
 * the registration API for plugin functions.
 */

export { functionRegistry, type ScheduledFunction } from "./registry";
export { taskCleanupFunction } from "./task-cleanup";

import { functionRegistry } from "./registry";
import { taskCleanupFunction } from "./task-cleanup";
import { getObsidianPlugin } from "@/plugins/obsidian";
import type { SyncResult } from "@/plugins/obsidian/types";

let _initialized = false;

/**
 * Register all built-in scheduled functions
 *
 * Should be called once during server startup.
 */
export function registerBuiltinFunctions(): void {
	if (_initialized) {
		console.warn(
			"[scheduler/functions] Built-in functions already registered",
		);
		return;
	}

	console.log("[scheduler/functions] Registering built-in functions...");

	// Register task cleanup function
	functionRegistry.register(taskCleanupFunction);

	_initialized = true;
	console.log(
		`[scheduler/functions] Registered ${functionRegistry.list().length} built-in functions`,
	);
}

/**
 * Register Obsidian plugin functions
 *
 * Should be called after the Obsidian plugin is initialized.
 */
export function registerObsidianFunctions(): void {
	const plugin = getObsidianPlugin();

	if (!plugin) {
		console.log(
			"[scheduler/functions] Obsidian plugin not available, skipping function registration",
		);
		return;
	}

	// Register obsidian.syncTasks function
	functionRegistry.register({
		name: "obsidian.syncTasks",
		description:
			"Sync tasks from Obsidian vault to database with checksum-based deduplication",
		configSchema: {
			type: "object",
			properties: {
				fullSync: {
					type: "boolean",
					default: true,
					description: "Perform full sync (default) or incremental",
				},
			},
		},
		handler: async (
			_config?: { fullSync?: boolean },
		): Promise<SyncResult & { writeBackCount: number }> => {
			const obsidian = getObsidianPlugin();
			if (!obsidian) {
				throw new Error("Obsidian plugin not initialized");
			}

			// Perform sync
			const syncResult = await obsidian.fullSync();

			// Process any write-backs
			const writeBackCount = await obsidian.processWriteBacks();

			return {
				...syncResult,
				writeBackCount,
			};
		},
	});

	console.log("[scheduler/functions] Registered obsidian.syncTasks function");
}

/**
 * Check if functions have been initialized
 */
export function isFunctionsInitialized(): boolean {
	return _initialized;
}
