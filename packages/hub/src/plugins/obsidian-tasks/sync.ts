/**
 * Obsidian Tasks Sync Engine
 *
 * This module implements the sync logic for bidirectional task synchronization between
 * Obsidian markdown files and the Remy task database.
 *
 * Design principles:
 * - Deep module: Simple sync interface hides complex diff/merge logic
 * - Idempotent: Safe to run multiple times on same data
 * - Loop prevention: Tracks pending writes to avoid infinite sync loops
 * - Checksum-based: Detects changes using content checksums
 *
 * Sync modes:
 * - fullSync(): Scans all watched files, extracts tasks, diffs with DB, upserts
 * - incrementalSync(): Processes only changed files
 * - writeBackCompletion(): Updates checkbox in .md file when task status changes
 *
 * Write-back rules:
 * - status -> done: Change `- [ ]` to `- [x]`
 * - status -> cancelled: Change `- [ ]` to `- [-]`
 * - Other changes: No write-back (future: support more fields)
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import picomatch from 'picomatch'
import type { HubDatabase } from '../../db/drizzle-client.js'
import { createTask, updateTask, getTask } from '../../db/queries/tasks.js'
import { MarkdownTaskParser } from '@remy/tools/obsidian/parser'
import type { Task as ParsedTask } from '@remy/tools/obsidian/parser'
import type { Task, CreateTaskInput, UpdateTaskInput } from '@remy/core/types'
import type { ObsidianConfig, TaskSyncConfig } from '@remy/tools/obsidian/types'

/**
 * Configuration for the sync engine
 * Derived from ObsidianConfig.taskSync + vaultPath
 */
export interface SyncEngineConfig {
  /**
   * Absolute path to the Obsidian vault (from ObsidianConfig.vaultPath)
   */
  vaultPath: string

  /**
   * Glob patterns for files to watch
   */
  watchPatterns: string[]

  /**
   * Glob patterns for files to ignore
   */
  ignorePatterns: string[]

  /**
   * Enable writing task updates back to vault files
   */
  writeBackEnabled: boolean
}

/**
 * Create SyncEngineConfig from ObsidianConfig
 */
export function createSyncEngineConfig(obsidianConfig: ObsidianConfig): SyncEngineConfig | null {
  const taskSync = obsidianConfig.taskSync
  if (!taskSync?.enabled) {
    return null
  }

  return {
    vaultPath: obsidianConfig.vaultPath,
    watchPatterns: taskSync.watchPatterns ?? ['**/*.md'],
    ignorePatterns: taskSync.ignorePatterns ?? ['.obsidian/**', '.git/**', '.trash/**'],
    writeBackEnabled: taskSync.writeBackEnabled ?? true,
  }
}

/**
 * Result of a sync operation
 */
export interface SyncResult {
  /**
   * Number of tasks created in database
   */
  created: number

  /**
   * Number of tasks updated in database
   */
  updated: number

  /**
   * Number of tasks deleted from database (file removed or task line removed)
   */
  deleted: number

  /**
   * Number of tasks that were unchanged
   */
  unchanged: number

  /**
   * Number of files processed
   */
  filesProcessed: number

  /**
   * Errors encountered during sync (non-fatal)
   */
  errors: Array<{ file: string; error: string }>
}

/**
 * Obsidian Tasks Sync Engine
 *
 * Handles bidirectional synchronization between Obsidian markdown files
 * and the Remy task database.
 */
export class ObsidianTasksSyncEngine {
  private config: SyncEngineConfig
  private db: HubDatabase
  private parser: MarkdownTaskParser
  private watchMatcher: ((path: string) => boolean) | null = null
  private ignoreMatcher: ((path: string) => boolean) | null = null

  /**
   * Set of file paths that have pending write-back operations
   * Used for loop prevention: when we write to a file, we track it here
   * so that the file watcher doesn't trigger another sync for our own write
   */
  private pendingWrites: Set<string> = new Set()

  constructor(config: SyncEngineConfig, db: HubDatabase) {
    this.config = config
    this.db = db
    this.parser = new MarkdownTaskParser({
      includeCompleted: true,
      parseHierarchy: false, // We don't need hierarchy for task sync
      extractCustomFields: true,
    })

    // Compile glob patterns for efficient matching
    this.watchMatcher = picomatch(this.config.watchPatterns)
    this.ignoreMatcher = picomatch(this.config.ignorePatterns)
  }

  /**
   * Perform a full sync of all watched files
   *
   * This scans the entire vault, extracts tasks from all matching files,
   * and synchronizes them with the database.
   *
   * @returns SyncResult with statistics
   */
  async fullSync(): Promise<SyncResult> {
    console.log('[ObsidianTasksSync] Starting full sync')

    const result: SyncResult = {
      created: 0,
      updated: 0,
      deleted: 0,
      unchanged: 0,
      filesProcessed: 0,
      errors: [],
    }

    // Step 1: Find all matching files
    const files = await this.findWatchedFiles()
    console.log(`[ObsidianTasksSync] Found ${files.length} files to process`)

    // Step 2: Extract tasks from all files
    const allParsedTasks: ParsedTask[] = []
    const fileTaskMap = new Map<string, ParsedTask[]>() // Track which tasks come from which files

    for (const file of files) {
      try {
        const tasks = await this.extractTasksFromFile(file)
        allParsedTasks.push(...tasks)
        fileTaskMap.set(file, tasks)
        result.filesProcessed++
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        console.error(`[ObsidianTasksSync] Error processing file ${file}:`, errorMessage)
        result.errors.push({ file, error: errorMessage })
      }
    }

    console.log(
      `[ObsidianTasksSync] Extracted ${allParsedTasks.length} tasks from ${result.filesProcessed} files`
    )

    // Step 3: Sync each task with database
    for (const parsedTask of allParsedTasks) {
      try {
        const syncAction = await this.syncTaskToDatabase(parsedTask)
        if (syncAction === 'created') {
          result.created++
        } else if (syncAction === 'updated') {
          result.updated++
        } else {
          result.unchanged++
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        console.error(`[ObsidianTasksSync] Error syncing task ${parsedTask.id}:`, errorMessage)
        result.errors.push({
          file: parsedTask.source.filePath,
          error: `Task ${parsedTask.title}: ${errorMessage}`,
        })
      }
    }

    console.log('[ObsidianTasksSync] Full sync complete:', result)
    return result
  }

  /**
   * Perform an incremental sync of specific files
   *
   * This processes only the changed files, extracting tasks and syncing with database.
   * More efficient than fullSync() when only a few files have changed.
   *
   * @param changedFiles - Array of absolute file paths that have changed
   * @returns SyncResult with statistics
   */
  async incrementalSync(changedFiles: string[]): Promise<SyncResult> {
    console.log(`[ObsidianTasksSync] Starting incremental sync for ${changedFiles.length} file(s)`)

    const result: SyncResult = {
      created: 0,
      updated: 0,
      deleted: 0,
      unchanged: 0,
      filesProcessed: 0,
      errors: [],
    }

    for (const file of changedFiles) {
      // Check if this file is in pendingWrites (loop prevention)
      if (this.pendingWrites.has(file)) {
        console.log(`[ObsidianTasksSync] Skipping ${file} (pending write-back)`)
        this.pendingWrites.delete(file)
        continue
      }

      // Check if file should be watched
      const relativePath = path.relative(this.config.vaultPath, file)
      if (!this.shouldWatch(relativePath)) {
        console.log(`[ObsidianTasksSync] Skipping ${file} (not in watch patterns)`)
        continue
      }

      try {
        // Check if file still exists (could have been deleted)
        if (!fs.existsSync(file)) {
          console.log(`[ObsidianTasksSync] File deleted: ${file}`)
          // TODO: Handle task deletion when file is removed
          // For now, we leave tasks in DB (they'll be orphaned)
          continue
        }

        // Extract tasks from file
        const tasks = await this.extractTasksFromFile(file)
        console.log(`[ObsidianTasksSync] Extracted ${tasks.length} task(s) from ${relativePath}`)

        // Sync each task with database
        for (const parsedTask of tasks) {
          try {
            const syncAction = await this.syncTaskToDatabase(parsedTask)
            if (syncAction === 'created') {
              result.created++
            } else if (syncAction === 'updated') {
              result.updated++
            } else {
              result.unchanged++
            }
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error)
            console.error(`[ObsidianTasksSync] Error syncing task ${parsedTask.id}:`, errorMessage)
            result.errors.push({
              file: parsedTask.source.filePath,
              error: `Task ${parsedTask.title}: ${errorMessage}`,
            })
          }
        }

        result.filesProcessed++
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        console.error(`[ObsidianTasksSync] Error processing file ${file}:`, errorMessage)
        result.errors.push({ file, error: errorMessage })
      }
    }

    console.log('[ObsidianTasksSync] Incremental sync complete:', result)
    return result
  }

  /**
   * Write task status change back to the Obsidian markdown file
   *
   * This updates the checkbox in the original markdown file when a task's
   * status changes in the database.
   *
   * Write-back rules:
   * - status -> done: Change `- [ ]` to `- [x]`
   * - status -> cancelled: Change `- [ ]` to `- [-]`
   * - Other changes: No write-back
   *
   * @param taskId - Database ID of the task (task_xxx format)
   * @param newStatus - New status of the task
   * @returns true if write-back was performed, false if skipped
   */
  async writeBackCompletion(taskId: string, newStatus: string): Promise<boolean> {
    if (!this.config.writeBackEnabled) {
      console.log('[ObsidianTasksSync] Write-back disabled in config')
      return false
    }

    // Only write back for status changes to done/cancelled
    if (newStatus !== 'done' && newStatus !== 'cancelled') {
      console.log(`[ObsidianTasksSync] No write-back needed for status: ${newStatus}`)
      return false
    }

    // Look up the task to get file path and line number
    const task = await getTask(taskId)
    if (!task) {
      console.error(`[ObsidianTasksSync] Task not found: ${taskId}`)
      return false
    }

    // Check if task is from Obsidian
    if (task.source !== 'obsidian' || !task.obsidianFile || !task.obsidianLine) {
      console.log(`[ObsidianTasksSync] Task ${taskId} is not from Obsidian, skipping write-back`)
      return false
    }

    const filePath = task.obsidianFile
    const lineNum = task.obsidianLine

    // Check if file exists
    if (!fs.existsSync(filePath)) {
      console.error(`[ObsidianTasksSync] File not found for write-back: ${filePath}`)
      return false
    }

    try {
      // Read file content
      const content = await fs.promises.readFile(filePath, 'utf-8')
      const lines = content.split('\n')

      // Check if line number is valid (1-indexed)
      if (lineNum < 1 || lineNum > lines.length) {
        console.error(`[ObsidianTasksSync] Line number ${lineNum} out of range in ${filePath}`)
        return false
      }

      const line = lines[lineNum - 1] // Convert to 0-indexed
      if (!line) {
        console.error(`[ObsidianTasksSync] Line ${lineNum} is empty or undefined`)
        return false
      }

      // Determine the new checkbox character
      const newChar = newStatus === 'done' ? 'x' : '-'

      // Replace the checkbox using regex
      const taskLineRegex = /^(\s*)- \[(.)\]\s*(.*)$/
      const match = line.match(taskLineRegex)

      if (!match) {
        console.error(`[ObsidianTasksSync] Line ${lineNum} is not a task checkbox: ${line}`)
        return false
      }

      const indent = match[1] || ''
      const currentChar = match[2] || ' '
      const taskText = match[3] || ''

      // Check if already in target state
      if (currentChar === newChar) {
        console.log(`[ObsidianTasksSync] Task already in state [${newChar}], no write-back needed`)
        return false
      }

      // Update the line
      lines[lineNum - 1] = `${indent}- [${newChar}] ${taskText}`

      // Write back to file
      const newContent = lines.join('\n')

      // Add to pendingWrites BEFORE writing (loop prevention)
      this.pendingWrites.add(filePath)

      await fs.promises.writeFile(filePath, newContent, 'utf-8')

      console.log(
        `[ObsidianTasksSync] Wrote back status change to ${filePath}:${lineNum} [${currentChar}] -> [${newChar}]`
      )

      // Note: pendingWrites is removed when file change event is processed in incrementalSync

      return true
    } catch (error) {
      // Remove from pendingWrites on error
      this.pendingWrites.delete(filePath)
      const errorMessage = error instanceof Error ? error.message : String(error)
      console.error(`[ObsidianTasksSync] Error writing back to ${filePath}:`, errorMessage)
      return false
    }
  }

  /**
   * Trigger write-back when a task's status changes
   *
   * This is the main entry point for bidirectional sync. Call this method
   * whenever a task's status is updated to determine if the Obsidian file
   * should be updated.
   *
   * @param taskId - Database ID of the task
   * @param oldStatus - Previous status of the task
   * @param newStatus - New status of the task
   * @returns true if write-back was performed, false otherwise
   */
  async triggerWriteBackOnStatusChange(
    taskId: string,
    oldStatus: string,
    newStatus: string
  ): Promise<boolean> {
    // Only trigger write-back for completion status changes
    if (newStatus !== 'done' && newStatus !== 'cancelled') {
      return false
    }

    // Skip if status didn't actually change to a completion state
    if (oldStatus === newStatus) {
      return false
    }

    return this.writeBackCompletion(taskId, newStatus)
  }

  /**
   * Clear a file from the pending writes set
   * (useful for manual loop prevention control)
   */
  clearPendingWrite(filePath: string): void {
    this.pendingWrites.delete(filePath)
  }

  /**
   * Get all files currently in the pending writes set
   * (useful for debugging)
   */
  getPendingWrites(): string[] {
    return Array.from(this.pendingWrites)
  }

  // ============================================================================
  // PRIVATE METHODS
  // ============================================================================

  /**
   * Find all files in the vault that match watch patterns
   */
  private async findWatchedFiles(): Promise<string[]> {
    const files: string[] = []

    const walkDir = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true })

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name)
        const relativePath = path.relative(this.config.vaultPath, fullPath)
        const normalizedPath = relativePath.split(path.sep).join('/')

        if (entry.isDirectory()) {
          // Check if directory should be ignored
          if (!this.ignoreMatcher || !this.ignoreMatcher(normalizedPath + '/')) {
            walkDir(fullPath)
          }
        } else if (entry.isFile()) {
          // Check if file should be watched
          if (this.shouldWatch(relativePath)) {
            files.push(fullPath)
          }
        }
      }
    }

    walkDir(this.config.vaultPath)
    return files
  }

  /**
   * Check if a file path should be watched based on patterns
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
   * Extract tasks from a markdown file using the parser
   */
  private async extractTasksFromFile(filePath: string): Promise<ParsedTask[]> {
    const content = await fs.promises.readFile(filePath, 'utf-8')

    // Parse frontmatter (simple extraction, not full YAML parsing)
    const frontmatter = this.extractFrontmatter(content)

    // Parse tasks
    const tasks = this.parser.parse(filePath, content, frontmatter)

    return tasks
  }

  /**
   * Extract frontmatter from markdown content
   * (Simple extraction - just returns empty object for now)
   */
  private extractFrontmatter(content: string): Record<string, unknown> {
    // TODO: Implement proper YAML frontmatter parsing
    // For now, return empty object
    return {}
  }

  /**
   * Sync a parsed task to the database
   *
   * This compares the parsed task with the existing database record (if any)
   * and creates or updates as needed. Handles bidirectional sync conflicts:
   *
   * Conflict Resolution (when status differs between DB and Obsidian):
   * - If DB was updated AFTER last sync → DB wins → write back to Obsidian
   * - If Obsidian was modified AFTER last sync → Obsidian wins → update DB
   *
   * Uses source_id (filepath:linenum) to find existing tasks from Obsidian,
   * not the database id (which is a generated task_xxx identifier).
   *
   * @param parsedTask - Task parsed from markdown file
   * @returns 'created' | 'updated' | 'unchanged'
   */
  private async syncTaskToDatabase(
    parsedTask: ParsedTask
  ): Promise<'created' | 'updated' | 'unchanged'> {
    const sourceId = parsedTask.id // Format: "filepath:linenum" - used as source_id

    // Calculate checksum of the task content for change detection
    const checksum = this.calculateChecksum(parsedTask.source.rawText)

    // Check if task exists in database by source_id (not by id)
    const existingTask = await this.findTaskBySourceId(sourceId)

    if (!existingTask) {
      // Create new task
      await this.createTaskFromParsed(parsedTask, checksum)
      return 'created'
    }

    // Task exists - check for status conflicts requiring bidirectional sync
    const obsidianStatus = this.mapParserStatusToDbStatus(parsedTask.status)
    const dbStatus = existingTask.status

    // Check for status conflict
    if (this.isStatusConflict(dbStatus, obsidianStatus)) {
      const resolution = await this.resolveStatusConflict(
        existingTask,
        parsedTask,
        obsidianStatus,
        checksum
      )
      return resolution
    }

    // No status conflict - check if content needs updating
    if (existingTask.obsidianChecksum === checksum) {
      // No changes detected
      return 'unchanged'
    }

    // Update existing task using its actual database ID
    await this.updateTaskFromParsed(existingTask.id, parsedTask, checksum)
    return 'updated'
  }

  /**
   * Check if there's a status conflict between DB and Obsidian
   *
   * A conflict exists when one shows complete and the other shows incomplete
   */
  private isStatusConflict(dbStatus: Task['status'], obsidianStatus: Task['status']): boolean {
    const dbComplete = dbStatus === 'done' || dbStatus === 'cancelled'
    const obsidianComplete = obsidianStatus === 'done' || obsidianStatus === 'cancelled'

    return dbComplete !== obsidianComplete
  }

  /**
   * Resolve a status conflict between DB and Obsidian
   *
   * Uses timestamp-based resolution:
   * - If DB.updatedAt > DB.obsidianSyncedAt → DB was updated after last sync → DB wins
   * - Otherwise → Obsidian was modified after last sync → Obsidian wins
   */
  private async resolveStatusConflict(
    existingTask: Task,
    parsedTask: ParsedTask,
    obsidianStatus: Task['status'],
    checksum: string
  ): Promise<'created' | 'updated' | 'unchanged'> {
    const dbStatus = existingTask.status
    const dbUpdatedAt = existingTask.updatedAt
    const lastSyncedAt = existingTask.obsidianSyncedAt

    // Determine which source wins
    const dbWins = lastSyncedAt && dbUpdatedAt > lastSyncedAt

    console.log(`[ObsidianTasksSync] Status conflict for "${existingTask.title}":`, {
      dbStatus,
      obsidianStatus,
      dbUpdatedAt: dbUpdatedAt?.toISOString(),
      lastSyncedAt: lastSyncedAt?.toISOString(),
      resolution: dbWins ? 'DB wins' : 'Obsidian wins',
    })

    if (dbWins) {
      // DB was updated after last sync - write back to Obsidian
      if (dbStatus === 'done' || dbStatus === 'cancelled') {
        const writeBackResult = await this.writeBackCompletion(existingTask.id, dbStatus)
        if (writeBackResult) {
          // Update the checksum and sync time after write-back
          // We need to recalculate checksum since we modified the file
          await updateTask(existingTask.id, {
            obsidianSyncedAt: new Date(),
          })
          console.log(
            `[ObsidianTasksSync] Wrote back ${dbStatus} status to Obsidian for: ${existingTask.title}`
          )
        }
      }
      return 'unchanged' // DB didn't change, we wrote to Obsidian
    } else {
      // Obsidian wins - update DB from Obsidian
      await this.updateTaskFromParsed(existingTask.id, parsedTask, checksum)
      return 'updated'
    }
  }

  /**
   * Find a task by its source_id (Obsidian filepath:linenum)
   *
   * Also checks the id field for backward compatibility with tasks
   * created before the fix that used filepath:linenum as the id.
   */
  private async findTaskBySourceId(sourceId: string): Promise<Task | null> {
    // Query the database for a task with matching source_id
    const { tasks } = require('../../db/drizzle-schema')
    const { eq, or } = require('drizzle-orm')

    // Search by source_id first, then by id for backward compatibility
    const [row] = await this.db
      .select()
      .from(tasks)
      .where(or(eq(tasks.source_id, sourceId), eq(tasks.id, sourceId)))
      .limit(1)

    if (!row) {
      return null
    }

    // Convert row to Task type (similar to rowToTask in queries/tasks.ts)
    return {
      id: row.id,
      source: row.source as Task['source'],
      sourceId: row.source_id,
      title: row.title,
      description: row.description,
      status: row.status as Task['status'],
      priority: row.priority ?? 0,
      dueAt: row.due_at ? new Date(row.due_at) : null,
      scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
      project: row.project,
      tags: Array.isArray(row.tags) ? row.tags : [],
      obsidianFile: row.obsidian_file,
      obsidianLine: row.obsidian_line,
      obsidianChecksum: row.obsidian_checksum,
      obsidianSyncedAt: row.obsidian_synced_at ? new Date(row.obsidian_synced_at) : null,
      threadId: row.thread_id,
      agentActionable: row.agent_actionable === true,
      sortOrder: row.sort_order ?? null,
      completedAt: row.completed_at ? new Date(row.completed_at) : null,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }
  }

  /**
   * Create a new task in the database from a parsed task
   *
   * Note: Does NOT pass an id, allowing createTask to generate a proper task_xxx ID.
   * The Obsidian filepath:linenum is stored as sourceId for later lookup.
   */
  private async createTaskFromParsed(parsedTask: ParsedTask, checksum: string): Promise<void> {
    const input: CreateTaskInput = {
      // Don't pass id - let createTask generate a proper task_xxx ID
      source: 'obsidian',
      sourceId: parsedTask.id, // filepath:linenum - used for lookup
      title: parsedTask.title,
      description: parsedTask.description ?? undefined,
      status: this.mapParserStatusToDbStatus(parsedTask.status),
      priority: this.mapParserPriorityToDbPriority(parsedTask.metadata.priority),
      dueAt: parsedTask.dates.due ?? undefined,
      scheduledAt: parsedTask.dates.scheduled ?? undefined,
      project: undefined, // Could extract from frontmatter or tags
      tags: parsedTask.metadata.tags,
      obsidianFile: parsedTask.source.filePath,
      obsidianLine: parsedTask.source.line,
      obsidianChecksum: checksum,
      obsidianSyncedAt: new Date(),
      threadId: undefined,
      agentActionable: false, // Could be determined by tags or other metadata
    }

    await createTask(input)
    console.log(`[ObsidianTasksSync] Created task: ${parsedTask.title}`)
  }

  /**
   * Update an existing task in the database from a parsed task
   *
   * @param taskId - The actual database task ID (task_xxx format)
   * @param parsedTask - The parsed task from Obsidian
   * @param checksum - Content checksum for change detection
   */
  private async updateTaskFromParsed(
    taskId: string,
    parsedTask: ParsedTask,
    checksum: string
  ): Promise<void> {
    const input: UpdateTaskInput = {
      title: parsedTask.title,
      description: parsedTask.description ?? undefined,
      status: this.mapParserStatusToDbStatus(parsedTask.status),
      priority: this.mapParserPriorityToDbPriority(parsedTask.metadata.priority),
      dueAt: parsedTask.dates.due ?? undefined,
      scheduledAt: parsedTask.dates.scheduled ?? undefined,
      tags: parsedTask.metadata.tags,
      obsidianLine: parsedTask.source.line,
      obsidianChecksum: checksum,
      obsidianSyncedAt: new Date(),
    }

    await updateTask(taskId, input)
    console.log(`[ObsidianTasksSync] Updated task: ${parsedTask.title}`)
  }

  /**
   * Calculate checksum of task content for change detection
   */
  private calculateChecksum(content: string): string {
    return createHash('sha256').update(content).digest('hex')
  }

  /**
   * Map parser's TaskStatus to database TaskStatus
   */
  private mapParserStatusToDbStatus(status: ParsedTask['status']): Task['status'] {
    switch (status) {
      case 'pending':
        return 'inbox'
      case 'completed':
        return 'done'
      case 'cancelled':
        return 'cancelled'
      case 'custom':
        return 'inbox' // Default to inbox for custom statuses
      default:
        return 'inbox'
    }
  }

  /**
   * Map parser's priority to database priority (0-3 scale)
   */
  private mapParserPriorityToDbPriority(priority: ParsedTask['metadata']['priority']): number {
    switch (priority) {
      case 'low':
        return 1
      case 'medium':
        return 2
      case 'high':
        return 3
      case 'urgent':
        return 3
      case null:
        return 0
      default:
        return 0
    }
  }
}
