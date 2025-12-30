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
import type { ObsidianConfig, TaskSyncConfig } from '@remy/tools/obsidian/types'

/**
 * Internal state tracked by the plugin
 */
export interface SyncState {
  watching: boolean
  lastSyncAt: Date | null
  lastChangeAt: Date | null
  debounceTimer: NodeJS.Timeout | null
  pendingChanges: number
  changedFiles: Set<string>
}

/**
 * File change event from the watcher
 */
export interface FileChangeEvent {
  type: 'create' | 'update' | 'delete' | 'rename'
  path: string
  previousPath?: string
  timestamp: Date
}

/**
 * Options for triggering a sync operation
 */
export interface SyncOptions {
  force?: boolean
  files?: string[]
  reason?: string
}

/**
 * Default task sync configuration values
 */
const DEFAULT_TASK_SYNC: Required<Omit<TaskSyncConfig, 'enabled'>> = {
  watchPatterns: ['**/*.md'],
  ignorePatterns: ['.obsidian/**', '.git/**', '.trash/**'],
  debounceMs: 2000,
  minIntervalMs: 10000,
  writeBackEnabled: true,
}

/**
 * Obsidian Tasks Plugin
 *
 * Watches an Obsidian vault for file changes and triggers task synchronization.
 * Uses configuration from the main Obsidian plugin config (ObsidianConfig.taskSync).
 *
 * Lifecycle:
 * 1. Create instance with ObsidianConfig (uses taskSync settings)
 * 2. Call start() to begin watching
 * 3. File changes trigger debounced syncs
 * 4. Call stop() to cleanup
 *
 * Example:
 * ```typescript
 * const plugin = new ObsidianTasksPlugin(obsidianConfig)
 * plugin.start()
 * // ... plugin watches files and triggers syncs ...
 * plugin.stop()
 * ```
 */
export class ObsidianTasksPlugin {
  private vaultPath: string
  private taskSyncConfig: Required<Omit<TaskSyncConfig, 'enabled'>>
  private state: SyncState
  private watcher: fs.FSWatcher | null = null
  private watchMatcher: ((path: string) => boolean) | null = null
  private ignoreMatcher: ((path: string) => boolean) | null = null

  /**
   * Callback invoked when a sync should be triggered
   * This is called after debouncing and rate limiting
   */
  private onSyncTrigger?: (files: string[]) => Promise<void>

  /**
   * Create a new ObsidianTasksPlugin
   *
   * @param obsidianConfig - Full Obsidian config (uses vaultPath and taskSync)
   * @param onSyncTrigger - Callback when sync should be triggered
   */
  constructor(obsidianConfig: ObsidianConfig, onSyncTrigger?: (files: string[]) => Promise<void>) {
    this.vaultPath = obsidianConfig.vaultPath

    // Merge taskSync config with defaults
    const taskSync = obsidianConfig.taskSync ?? { enabled: false }
    this.taskSyncConfig = {
      watchPatterns: taskSync.watchPatterns ?? DEFAULT_TASK_SYNC.watchPatterns,
      ignorePatterns: taskSync.ignorePatterns ?? DEFAULT_TASK_SYNC.ignorePatterns,
      debounceMs: taskSync.debounceMs ?? DEFAULT_TASK_SYNC.debounceMs,
      minIntervalMs: taskSync.minIntervalMs ?? DEFAULT_TASK_SYNC.minIntervalMs,
      writeBackEnabled: taskSync.writeBackEnabled ?? DEFAULT_TASK_SYNC.writeBackEnabled,
    }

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
    if (!fs.existsSync(this.vaultPath)) {
      throw new Error(`Vault path does not exist: ${this.vaultPath}`)
    }

    // Compile glob patterns for efficient matching
    this.watchMatcher = picomatch(this.taskSyncConfig.watchPatterns)
    this.ignoreMatcher = picomatch(this.taskSyncConfig.ignorePatterns)

    // Start recursive file watcher using Bun's native fs.watch
    this.watcher = fs.watch(this.vaultPath, { recursive: true }, (eventType, filename) => {
      if (!filename) return

      const absolutePath = path.join(this.vaultPath, filename)
      const relativePath = path.relative(this.vaultPath, absolutePath)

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
    console.log(`[ObsidianTasksPlugin] Started watching vault: ${this.vaultPath}`)
    console.log(
      `[ObsidianTasksPlugin] Watch patterns: ${this.taskSyncConfig.watchPatterns.join(', ')}`
    )
    console.log(
      `[ObsidianTasksPlugin] Ignore patterns: ${this.taskSyncConfig.ignorePatterns.join(', ')}`
    )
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
    const relativePath = path.relative(this.vaultPath, event.path)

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
    }, this.taskSyncConfig.debounceMs)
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
      if (timeSinceLastSync < this.taskSyncConfig.minIntervalMs) {
        const remainingMs = this.taskSyncConfig.minIntervalMs - timeSinceLastSync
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
   * Get task sync configuration (for debugging/monitoring)
   */
  getTaskSyncConfig(): Readonly<typeof this.taskSyncConfig> {
    return { ...this.taskSyncConfig }
  }

  /**
   * Get vault path
   */
  getVaultPath(): string {
    return this.vaultPath
  }
}

// Re-export ObsidianConfig types for convenience
export type { ObsidianConfig, TaskSyncConfig } from '@remy/tools/obsidian/types'
