/**
 * Obsidian Plugin Type Definitions
 */

/**
 * Task sync configuration for the Obsidian plugin
 */
export interface TaskSyncConfig {
	enabled: boolean;
	watchPatterns: string[];
	ignorePatterns: string[];
	debounceMs: number;
	minIntervalMs: number;
	writeBackEnabled: boolean;
}

/**
 * Main Obsidian plugin configuration
 */
export interface ObsidianConfig {
	vaultPath: string;
	dailyNotePattern?: string;
	timezone?: string;
	enableGit?: boolean;
	cacheDir?: string;
	taskSync?: TaskSyncConfig;
}

/**
 * Parsed task from a markdown file
 */
export interface ParsedTask {
	/** Unique identifier: filepath:linenum */
	id: string;
	/** Task title (text after checkbox) */
	title: string;
	/** Optional task description (from following lines) */
	description: string | null;
	/** Task status based on checkbox state */
	status: "pending" | "done" | "cancelled";
	/** Source information */
	source: {
		/** Relative path within vault */
		filePath: string;
		/** Line number (1-indexed) */
		line: number;
		/** Number of lines for this task */
		lineCount: number;
		/** Section heading the task is under */
		section: string | null;
		/** Obsidian block ID if present */
		blockId: string | null;
		/** Raw text of the task line */
		rawText: string;
	};
	/** Date metadata extracted from task */
	dates: {
		due: Date | null;
		scheduled: Date | null;
		created: Date | null;
		completed: Date | null;
	};
	/** Additional metadata */
	metadata: {
		priority: "low" | "medium" | "high" | "urgent" | null;
		tags: string[];
		project: string | null;
	};
}

/**
 * Result of a sync operation
 */
export interface SyncResult {
	created: number;
	updated: number;
	deleted: number;
	unchanged: number;
	filesProcessed: number;
	errors: Array<{ file: string; error: string }>;
}

/**
 * Task update for write-back operations
 */
export interface TaskWriteBack {
	filePath: string;
	lineNumber: number;
	newStatus: "done" | "cancelled";
}

/**
 * Plugin state for tracking sync status
 */
export interface PluginState {
	watching: boolean;
	lastSyncAt: Date | null;
	syncInProgress: boolean;
	changedFiles: Set<string>;
}
