/**
 * Obsidian Tasks Plugin
 *
 * This plugin watches markdown files in an Obsidian vault and triggers
 * incremental syncs when tasks are modified. It follows the lifecycle
 * pattern established by the Scheduler (start/stop).
 *
 * Design principles:
 * - Deep module: Simple start/stop interface hides complex file watching
 * - Idempotent: Safe to call start/stop multiple times
 * - Rate-limited: Debouncing and minimum interval prevent excessive syncs
 * - Extensible: Sync engine is pluggable (implemented separately)
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import * as picomatch from 'picomatch'
import type { FileChangeEvent, ObsidianTasksPluginConfig, SyncOptions, SyncState } from './types.js'

/**
 * Default configuration values
 */
const DEFAULT_CONFIG: Partial<ObsidianTasksPluginConfig> = {
  watchPatterns: ['**/*.md'],
  ignorePatterns: ['.obsidian/**', '.git/**', '.trash/**'],
  debounceMs: 2000,
  minIntervalMs: 10000,
  writeBackEnabled: true,
}

/**
 * Obsidian Tasks Plugin
 *
 * Lifecycle:
 * 1. Create instance with config
 * 2. Call start() to begin watching
 * 3. File changes trigger debounced syncs
 * 4. Call stop() to cleanup
 *
 * Example:
 * ```typescript
 * const plugin = new ObsidianTasksPlugin({
 *   vaultPath: '/path/to/vault',
 *   debounceMs: 2000,
 *   minIntervalMs: 10000
 * })
 *
 * plugin.start()
 * // ... plugin watches files and triggers syncs ...
 * plugin.stop()
 * ```
 */
export class ObsidianTasksPlugin {
  private config: ObsidianTasksPluginConfig
  private state: SyncState
  private watcher: fs.FSWatcher | null = null
  private watchMatcher: ((path: string) => boolean) | null = null
  private ignoreMatcher: ((path: string) => boolean) | null = null

  /**
   * Callback invoked when a sync should be triggered
   * This is called after debouncing and rate limiting
   */
  private onSyncTrigger?: (files: string[]) => Promise<void>

  constructor(
    config: ObsidianTasksPluginConfig,
    onSyncTrigger?: (files: string[]) => Promise<void>
  ) {
    // Merge with defaults
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    } as ObsidianTasksPluginConfig

    this.onSyncTrigger = onSyncTrigger

    // Initialize state
    this.state = {
      watching: false,
      lastSyncAt: null,
      lastChangeAt: null,
      debounceTimer: null,
      pendingChanges: 0,
      changedFiles: new Set(),
    }
  }

  /**
   * Start watching the vault for file changes
   *
   * Idempotent: Safe to call multiple times (no-op if already started)
   */
  start(): void {
    if (this.state.watching) {
      console.log('[ObsidianTasksPlugin] Already watching, skipping start()')
      return
    }

    // Validate vault path exists
    if (!fs.existsSync(this.config.vaultPath)) {
      throw new Error(`Vault path does not exist: ${this.config.vaultPath}`)
    }

    // Compile glob patterns for efficient matching
    this.watchMatcher = picomatch(this.config.watchPatterns)
    this.ignoreMatcher = picomatch(this.config.ignorePatterns)

    // Start recursive file watcher using Bun's native fs.watch
    this.watcher = fs.watch(this.config.vaultPath, { recursive: true }, (eventType, filename) => {
      if (!filename) return

      const absolutePath = path.join(this.config.vaultPath, filename)
      const relativePath = path.relative(this.config.vaultPath, absolutePath)

      // Check if this file should be watched
      if (!this.shouldWatch(relativePath)) {
        return
      }

      // Determine change type
      const exists = fs.existsSync(absolutePath)
      const changeType = eventType === 'rename' && !exists ? 'delete' : 'update'

      const event: FileChangeEvent = {
        type: changeType,
        path: absolutePath,
        timestamp: new Date(),
      }

      this.handleFileChange(event)
    })

    this.state.watching = true
    console.log(`[ObsidianTasksPlugin] Started watching vault: ${this.config.vaultPath}`)
    console.log(`[ObsidianTasksPlugin] Watch patterns: ${this.config.watchPatterns.join(', ')}`)
    console.log(`[ObsidianTasksPlugin] Ignore patterns: ${this.config.ignorePatterns.join(', ')}`)
  }

  /**
   * Stop watching the vault
   *
   * Idempotent: Safe to call multiple times (no-op if already stopped)
   */
  stop(): void {
    if (!this.state.watching) {
      console.log('[ObsidianTasksPlugin] Not watching, skipping stop()')
      return
    }

    // Cancel any pending debounce timer
    if (this.state.debounceTimer) {
      clearTimeout(this.state.debounceTimer)
      this.state.debounceTimer = null
    }

    // Close file watcher
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
    }

    this.state.watching = false
    this.state.changedFiles.clear()
    this.state.pendingChanges = 0

    console.log('[ObsidianTasksPlugin] Stopped watching vault')
  }

  /**
   * Check if a file path should be watched based on patterns
   *
   * @param relativePath - Path relative to vault root
   * @returns true if file should be watched, false if ignored
   */
  private shouldWatch(relativePath: string): boolean {
    // Normalize path separators for cross-platform compatibility
    const normalizedPath = relativePath.split(path.sep).join('/')

    // Check ignore patterns first (takes precedence)
    if (this.ignoreMatcher && this.ignoreMatcher(normalizedPath)) {
      return false
    }

    // Check watch patterns
    if (this.watchMatcher && this.watchMatcher(normalizedPath)) {
      return true
    }

    return false
  }

  /**
   * Handle a file change event
   *
   * Implements debouncing and rate limiting:
   * 1. Add file to pending changes
   * 2. Cancel existing debounce timer
   * 3. Schedule new sync after debounceMs
   * 4. Respect minIntervalMs between syncs
   *
   * @param event - File change event
   */
  private handleFileChange(event: FileChangeEvent): void {
    const relativePath = path.relative(this.config.vaultPath, event.path)

    console.log(`[ObsidianTasksPlugin] File ${event.type}: ${relativePath}`)

    // Track this file as changed
    this.state.changedFiles.add(event.path)
    this.state.pendingChanges = this.state.changedFiles.size
    this.state.lastChangeAt = event.timestamp

    // Cancel existing debounce timer
    if (this.state.debounceTimer) {
      clearTimeout(this.state.debounceTimer)
    }

    // Schedule sync after debounce delay
    this.state.debounceTimer = setTimeout(() => {
      this.scheduleSync({ reason: 'file-changes' })
    }, this.config.debounceMs)
  }

  /**
   * Schedule a sync operation
   *
   * Respects rate limiting (minIntervalMs) and triggers onSyncTrigger callback
   *
   * @param options - Sync options
   */
  private async scheduleSync(options: SyncOptions = {}): Promise<void> {
    const now = new Date()

    // Check rate limiting (unless force=true)
    if (!options.force && this.state.lastSyncAt) {
      const timeSinceLastSync = now.getTime() - this.state.lastSyncAt.getTime()
      if (timeSinceLastSync < this.config.minIntervalMs) {
        const remainingMs = this.config.minIntervalMs - timeSinceLastSync
        console.log(`[ObsidianTasksPlugin] Rate limited, rescheduling in ${remainingMs}ms`)

        // Reschedule after the minimum interval
        this.state.debounceTimer = setTimeout(() => {
          this.scheduleSync(options)
        }, remainingMs)
        return
      }
    }

    // Get files to sync
    const filesToSync = options.files || Array.from(this.state.changedFiles)

    if (filesToSync.length === 0) {
      console.log('[ObsidianTasksPlugin] No files to sync')
      return
    }

    console.log(`[ObsidianTasksPlugin] Triggering sync for ${filesToSync.length} file(s)`)
    console.log(`[ObsidianTasksPlugin] Reason: ${options.reason || 'manual'}`)

    // Clear pending changes before triggering sync
    this.state.changedFiles.clear()
    this.state.pendingChanges = 0
    this.state.lastSyncAt = now
    this.state.debounceTimer = null

    // Trigger the sync callback
    if (this.onSyncTrigger) {
      try {
        await this.onSyncTrigger(filesToSync)
        console.log('[ObsidianTasksPlugin] Sync completed successfully')
      } catch (error) {
        console.error('[ObsidianTasksPlugin] Sync failed:', error)
        // Don't throw - allow plugin to continue watching
      }
    } else {
      console.warn('[ObsidianTasksPlugin] No onSyncTrigger callback configured')
    }
  }

  /**
   * Manually trigger a sync (bypasses rate limiting)
   *
   * Useful for testing or forcing immediate sync
   *
   * @param options - Sync options
   */
  async triggerSync(options: SyncOptions = {}): Promise<void> {
    await this.scheduleSync({ ...options, force: true })
  }

  /**
   * Check if the plugin is currently watching
   */
  isWatching(): boolean {
    return this.state.watching
  }

  /**
   * Get current state (for debugging/monitoring)
   */
  getState(): Readonly<SyncState> {
    return {
      ...this.state,
      changedFiles: new Set(this.state.changedFiles),
    }
  }

  /**
   * Get configuration (for debugging/monitoring)
   */
  getConfig(): Readonly<ObsidianTasksPluginConfig> {
    return { ...this.config }
  }
}

// Re-export types for convenience
export type {
  FileChangeEvent,
  ObsidianTasksPluginConfig,
  SyncOptions,
  SyncState,
} from './types.js'
