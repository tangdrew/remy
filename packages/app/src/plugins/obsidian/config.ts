/**
 * Obsidian Plugin Configuration Loader
 *
 * Loads and validates configuration from .remy/plugins/obsidian.md
 */

import { existsSync } from "fs";
import { readFile, access, constants } from "fs/promises";
import { homedir } from "os";
import { dirname, join, resolve } from "path";
import yaml from "js-yaml";
import type { ObsidianConfig, TaskSyncConfig } from "./types";

const CONFIG_RELATIVE_PATH = "plugins/obsidian.md";

interface PluginConfigFile {
	plugin: string;
	export: string;
	enabled: boolean;
	config: {
		vaultPath: string;
		dailyNotePattern?: string;
		timezone?: string;
		enableGit?: boolean;
		cacheDir?: string;
		taskSync?: Partial<TaskSyncConfig>;
	};
}

/**
 * Default task sync configuration
 */
const DEFAULT_TASK_SYNC: TaskSyncConfig = {
	enabled: false,
	watchPatterns: ["**/*.md"],
	ignorePatterns: [".obsidian/**", ".git/**", ".trash/**"],
	debounceMs: 2000,
	minIntervalMs: 10000,
	writeBackEnabled: true,
};

/**
 * Find the .remy directory
 *
 * Looks for .remy directory in this order:
 * 1. REMY_DIR environment variable
 * 2. Walk up from cwd to find .remy directory
 * 3. Fall back to cwd/.remy
 */
function findRemyDir(): string {
	// Check REMY_DIR env var first
	if (process.env.REMY_DIR) {
		return process.env.REMY_DIR;
	}

	// Walk up from cwd to find .remy directory
	let dir = process.cwd();
	const root = dirname(dir);

	while (dir !== root) {
		const remyPath = join(dir, ".remy");
		if (existsSync(remyPath)) {
			return remyPath;
		}
		dir = dirname(dir);
	}

	// Fall back to cwd/.remy
	return join(process.cwd(), ".remy");
}

/**
 * Expand ~ in paths to the home directory
 */
function expandPath(path: string): string {
	if (path.startsWith("~/")) {
		return join(homedir(), path.slice(2));
	}
	if (path.startsWith("~")) {
		return join(homedir(), path.slice(1));
	}
	return path;
}

/**
 * Extract YAML frontmatter from markdown content
 */
function extractFrontmatter(content: string): string | null {
	const match = content.match(/^---\n([\s\S]*?)\n---/);
	return match ? match[1] : null;
}

/**
 * Load Obsidian configuration from the .remy directory
 *
 * @param baseDir - Base directory to look for .remy folder (defaults to auto-detected)
 * @returns ObsidianConfig if enabled, null otherwise
 */
export async function loadObsidianConfig(
	baseDir?: string,
): Promise<ObsidianConfig | null> {
	const remyDir = baseDir ?? findRemyDir();
	const configFile = resolve(remyDir, CONFIG_RELATIVE_PATH);

	try {
		// Check if config file exists
		try {
			await access(configFile, constants.R_OK);
		} catch {
			console.log(
				`[obsidian/config] No config file found at ${configFile}`,
			);
			return null;
		}

		const content = await readFile(configFile, "utf-8");
		const frontmatter = extractFrontmatter(content);

		if (!frontmatter) {
			console.warn(
				`[obsidian/config] No frontmatter found in ${configFile}`,
			);
			return null;
		}

		const parsed = yaml.load(frontmatter) as PluginConfigFile;

		if (!parsed.enabled) {
			console.log("[obsidian/config] Plugin is disabled");
			return null;
		}

		if (!parsed.config?.vaultPath) {
			console.error("[obsidian/config] Missing required vaultPath config");
			return null;
		}

		// Expand and resolve the vault path
		const vaultPath = expandPath(parsed.config.vaultPath);

		// Check if vault exists
		try {
			await access(join(vaultPath, ".obsidian"), constants.R_OK);
		} catch {
			console.warn(
				`[obsidian/config] Vault not found at ${vaultPath} (no .obsidian folder)`,
			);
			// Continue anyway - vault might not exist yet
		}

		// Merge task sync config with defaults
		const taskSync: TaskSyncConfig = {
			...DEFAULT_TASK_SYNC,
			...parsed.config.taskSync,
		};

		const config: ObsidianConfig = {
			vaultPath,
			dailyNotePattern: parsed.config.dailyNotePattern,
			timezone: parsed.config.timezone,
			enableGit: parsed.config.enableGit,
			cacheDir: parsed.config.cacheDir,
			taskSync,
		};

		console.log(
			`[obsidian/config] Loaded config for vault: ${vaultPath}`,
		);
		console.log(
			`[obsidian/config] Task sync: ${taskSync.enabled ? "enabled" : "disabled"}`,
		);

		return config;
	} catch (error) {
		console.error(
			"[obsidian/config] Failed to load config:",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

/**
 * Get the absolute path within the vault
 */
export function resolveVaultPath(
	config: ObsidianConfig,
	relativePath: string,
): string {
	return resolve(config.vaultPath, relativePath);
}

/**
 * Get the relative path within the vault
 */
export function getRelativeVaultPath(
	config: ObsidianConfig,
	absolutePath: string,
): string {
	if (absolutePath.startsWith(config.vaultPath)) {
		return absolutePath.slice(config.vaultPath.length + 1);
	}
	return absolutePath;
}
