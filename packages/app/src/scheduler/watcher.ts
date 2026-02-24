/**
 * Schedule File Watcher
 *
 * Watches .remy/schedules/ for file changes and re-syncs to database.
 * Uses fs.watch with debouncing since file saves can fire multiple events.
 */

import { existsSync, watch } from "node:fs";
import { syncSchedulesToDatabase } from "./sync";

/**
 * Watch schedule files for changes and auto-sync to database
 *
 * @param schedulesDir - Path to .remy/schedules/ directory
 * @returns Cleanup function that closes the watcher
 */
export function watchScheduleFiles(schedulesDir: string): () => void {
	if (!existsSync(schedulesDir)) {
		console.log(
			`[scheduler/watcher] Schedules directory does not exist, skipping watch: ${schedulesDir}`,
		);
		return () => {};
	}

	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let watcher: ReturnType<typeof watch>;

	try {
		watcher = watch(schedulesDir, (eventType, filename) => {
			// Only care about .md files
			if (!filename?.endsWith(".md")) return;

			// Debounce: file saves can fire multiple events
			if (debounceTimer) clearTimeout(debounceTimer);
			debounceTimer = setTimeout(async () => {
				console.log(
					`[scheduler/watcher] Detected ${eventType} on ${filename}, re-syncing schedules...`,
				);
				try {
					const result = await syncSchedulesToDatabase({
						schedulesDir,
						disableOrphans: false,
						verbose: false,
					});

					const total =
						result.created + result.updated + result.unchanged;
					const parts: string[] = [];
					if (result.created > 0)
						parts.push(`${result.created} created`);
					if (result.updated > 0)
						parts.push(`${result.updated} updated`);
					if (result.unchanged > 0)
						parts.push(`${result.unchanged} unchanged`);

					console.log(
						`[scheduler/watcher] Synced ${total} schedule(s): ${parts.join(", ")}`,
					);

					if (result.errors.length > 0) {
						for (const error of result.errors) {
							console.warn(`[scheduler/watcher] Error: ${error}`);
						}
					}
				} catch (error) {
					console.error(
						"[scheduler/watcher] Failed to sync schedules:",
						error,
					);
				}
			}, 500);
		});

		console.log(
			`[scheduler/watcher] Watching ${schedulesDir} for changes`,
		);
	} catch (error) {
		console.error(
			"[scheduler/watcher] Failed to start watcher:",
			error,
		);
		return () => {};
	}

	return () => {
		if (debounceTimer) clearTimeout(debounceTimer);
		watcher.close();
	};
}
