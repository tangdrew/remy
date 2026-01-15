/**
 * Server Initialization
 *
 * Handles lazy initialization of server-side components:
 * - Scheduled functions registry
 * - Obsidian plugin
 *
 * This module uses lazy initialization pattern similar to the database instance.
 * Components are initialized on first use rather than at import time.
 */

import {
	registerBuiltinFunctions,
	registerObsidianFunctions,
	isFunctionsInitialized,
} from "@/scheduler/functions";
import {
	initializeObsidianPlugin,
	getObsidianPlugin,
	shutdownObsidianPlugin,
} from "@/plugins/obsidian";

let _initialized = false;
let _initializing = false;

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
	shutdownObsidianPlugin();
	_initialized = false;
	console.log("[server/init] Server shutdown complete");
}
