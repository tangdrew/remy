/**
 * Obsidian Tasks Plugin - Type Definitions
 *
 * This file defines the configuration and state types for the Obsidian task sync plugin.
 * The plugin watches markdown files in an Obsidian vault and triggers sync operations
 * when tasks are added, modified, or completed.
 */

/**
 * Configuration for the Obsidian Tasks plugin
 */
export interface ObsidianTasksPluginConfig {
  /**
   * Absolute path to the Obsidian vault directory
   * Example: "/Users/username/Documents/obsidian-vault"
   */
  vaultPath: string

  /**
   * Glob patterns for files to watch
   * Example: ["Daily/*.md", "Projects/ ** /*.md"] (remove spaces)
   * Default: ["** /*.md"] (remove spaces)
   */
  watchPatterns: string[]

  /**
   * Glob patterns for files/directories to ignore
   * Example: ["Templates/ ** ", ".obsidian/ ** ", ".git/ ** "] (remove spaces)
   * Default: [".obsidian/ ** ", ".git/ ** ", ".trash/ ** "] (remove spaces)
   */
  ignorePatterns: string[]

  /**
   * Debounce delay in milliseconds - wait this long after last file change
   * before triggering a sync. Prevents excessive syncs during rapid edits.
   * Default: 2000
   */
  debounceMs: number

  /**
   * Minimum interval between syncs in milliseconds.
   * Even if files change, don't sync more frequently than this.
   * Default: 10000
   */
  minIntervalMs: number

  /**
   * Enable writing task updates back to vault files
   * Default: true
   */
  writeBackEnabled: boolean
}

/**
 * Internal state tracked by the plugin
 */
export interface SyncState {
  /**
   * Whether the file watcher is currently running
   */
  watching: boolean

  /**
   * Timestamp of the last sync operation (UTC)
   */
  lastSyncAt: Date | null

  /**
   * Timestamp of the last file change detected (UTC)
   */
  lastChangeAt: Date | null

  /**
   * Debounce timer ID (for cancelling pending syncs)
   */
  debounceTimer: NodeJS.Timeout | null

  /**
   * Number of pending file changes waiting to be synced
   */
  pendingChanges: number

  /**
   * Files that have changed since last sync
   */
  changedFiles: Set<string>
}

/**
 * File change event from the watcher
 */
export interface FileChangeEvent {
  /**
   * Type of change
   */
  type: 'create' | 'update' | 'delete' | 'rename'

  /**
   * Absolute path to the changed file
   */
  path: string

  /**
   * For rename events, the previous path
   */
  previousPath?: string

  /**
   * Timestamp when the change was detected
   */
  timestamp: Date
}

/**
 * Options for triggering a sync operation
 */
export interface SyncOptions {
  /**
   * Force sync even if within minIntervalMs
   */
  force?: boolean

  /**
   * Specific files to sync (if not provided, syncs all changed files)
   */
  files?: string[]

  /**
   * Reason for the sync (for logging/debugging)
   */
  reason?: string
}
