/**
 * Server Initialization
 *
 * Handles lazy initialization of server-side components:
 * - Scheduled functions registry
 * - Obsidian plugin
 * - Schedule file loading and syncing
 * - Scheduler polling
 *
 * This module uses lazy initialization pattern similar to the database instance.
 * Components are initialized on first use rather than at import time.
 */

import {
	getObsidianPlugin,
	initializeObsidianPlugin,
	shutdownObsidianPlugin,
} from "@/plugins/obsidian";
import {
	isFunctionsInitialized,
	registerBuiltinFunctions,
	registerObsidianFunctions,
} from "@/scheduler/functions";
import { getDefaultSchedulesDir } from "@/scheduler/loader";
import { getScheduler, shutdownScheduler } from "@/scheduler/scheduler";
import { type SyncResult, syncSchedulesToDatabase } from "@/scheduler/sync";
import { watchScheduleFiles } from "@/scheduler/watcher";

let _initialized = false;
let _initializing = false;
let _initResult: InitResult | null = null;
let _cleanupScheduleWatcher: (() => void) | null = null;

/**
 * Result of server initialization
 */
export interface InitResult {
	schedulesDir: string;
	schedulesSynced: number;
	schedulesCreated: number;
	schedulesUpdated: number;
	obsidianEnabled: boolean;
	schedulerStarted: boolean;
}

/**
 * Get the last initialization result
 */
export function getInitResult(): InitResult | null {
	return _initResult;
}

/**
 * Log schedule sync result with helpful info
 */
function logScheduleSyncResult(result: SyncResult, schedulesDir: string): void {
	const total = result.created + result.updated + result.unchanged;

	if (total === 0) {
		console.log(`[server/init] No schedule files found in ${schedulesDir}`);
		return;
	}

	const parts: string[] = [];
	if (result.created > 0) parts.push(`${result.created} created`);
	if (result.updated > 0) parts.push(`${result.updated} updated`);
	if (result.unchanged > 0) parts.push(`${result.unchanged} unchanged`);
	if (result.disabled > 0) parts.push(`${result.disabled} disabled`);

	console.log(`[server/init] Synced ${total} schedule(s): ${parts.join(", ")}`);

	if (result.errors.length > 0) {
		console.warn(
			`[server/init] Schedule sync had ${result.errors.length} error(s)`,
		);
		for (const error of result.errors) {
			console.warn(`  - ${error}`);
		}
	}
}

/**
 * Initialize all server-side components
 *
 * Safe to call multiple times - will only initialize once.
 * Uses a lock to prevent concurrent initialization.
 */
export async function initializeServer(): Promise<void> {
	if (_initialized) return;
	if (_initializing) {
		// Wait for ongoing initialization to complete
		await new Promise<void>((resolve) => {
			const checkInterval = setInterval(() => {
				if (_initialized) {
					clearInterval(checkInterval);
					resolve();
				}
			}, 100);
		});
		return;
	}

	_initializing = true;

	try {
		console.log("[server/init] Starting server initialization...");

		// 1. Register built-in scheduled functions
		if (!isFunctionsInitialized()) {
			registerBuiltinFunctions();
		}

		// 2. Initialize Obsidian plugin (if configured)
		if (!getObsidianPlugin()) {
			await initializeObsidianPlugin();
		}

		// 3. Register Obsidian functions (if plugin is available)
		registerObsidianFunctions();

		// 4. Sync schedule files from .remy/schedules to database
		const schedulesDir = getDefaultSchedulesDir();
		console.log(`[server/init] Syncing schedules from ${schedulesDir}...`);
		const syncResult = await syncSchedulesToDatabase({
			schedulesDir,
			disableOrphans: false,
			verbose: false,
		});
		logScheduleSyncResult(syncResult, schedulesDir);

		// 5. Start the scheduler
		const scheduler = getScheduler();
		scheduler.start();
		console.log("[server/init] Scheduler started (poll interval: 5s)");

		// 6. Watch schedule files for live changes
		_cleanupScheduleWatcher = watchScheduleFiles(schedulesDir);

		// Store init result for API response
		_initResult = {
			schedulesDir,
			schedulesSynced:
				syncResult.created + syncResult.updated + syncResult.unchanged,
			schedulesCreated: syncResult.created,
			schedulesUpdated: syncResult.updated,
			obsidianEnabled: !!getObsidianPlugin(),
			schedulerStarted: scheduler.isRunning(),
		};

		_initialized = true;
		console.log("[server/init] Server initialization complete");
	} catch (error) {
		console.error(
			"[server/init] Initialization failed:",
			error instanceof Error ? error.message : error,
		);
		throw error;
	} finally {
		_initializing = false;
	}
}

/**
 * Check if server has been initialized
 */
export function isServerInitialized(): boolean {
	return _initialized;
}

/**
 * Ensure server is initialized before continuing
 *
 * Call this from any server-side code that depends on initialization.
 */
export async function ensureServerInitialized(): Promise<void> {
	if (!_initialized) {
		await initializeServer();
	}
}

/**
 * Shutdown server components
 *
 * Used during graceful shutdown or in tests.
 */
export function shutdownServer(): void {
	console.log("[server/init] Shutting down server components...");
	if (_cleanupScheduleWatcher) {
		_cleanupScheduleWatcher();
		_cleanupScheduleWatcher = null;
	}
	shutdownScheduler();
	shutdownObsidianPlugin();
	_initialized = false;
	console.log("[server/init] Server shutdown complete");
}
