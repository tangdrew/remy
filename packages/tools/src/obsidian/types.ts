/**
 * Obsidian Plugin Types
 *
 * Type definitions for Obsidian vault automation tools.
 * Based on design docs: docs/obsidian-tools-spec.md and docs/obsidian-task-schema.md
 */

import type { ToolResult } from '@remy/core/types'

// ============================================================================
// Configuration
// ============================================================================

export interface ObsidianConfig {
  /** Root path to Obsidian vault (validated on init) */
  vaultPath: string

  /** Pattern for daily note paths (supports date tokens) */
  dailyNotePattern?: string // default: "10 - Daily Notes/YYYY-MM-DD.md"

  /** Timezone for daily note date resolution */
  timezone?: string // default: "America/Los_Angeles"

  /** Enable git integration for change detection */
  enableGit?: boolean // default: true

  /** Cache directory for storing state between runs */
  cacheDir?: string // default: ".obsidian-agent-cache"

  /** Task sync configuration (for background DB sync) */
  taskSync?: TaskSyncConfig
}

/**
 * Configuration for background task synchronization
 *
 * When enabled, the hub will watch for file changes in the vault
 * and automatically sync tasks to the database.
 */
export interface TaskSyncConfig {
  /** Enable background task sync (default: false) */
  enabled: boolean

  /**
   * Glob patterns for files to watch for tasks
   * Example: ["Daily/*.md", "Projects/**\/*.md"]
   * Default: ["**\/*.md"]
   */
  watchPatterns?: string[]

  /**
   * Glob patterns for files/directories to ignore
   * Example: ["Templates/**", ".obsidian/**"]
   * Default: [".obsidian/**", ".git/**", ".trash/**"]
   */
  ignorePatterns?: string[]

  /**
   * Debounce delay in milliseconds
   * Wait this long after last file change before triggering sync
   * Default: 2000
   */
  debounceMs?: number

  /**
   * Minimum interval between syncs in milliseconds
   * Default: 10000
   */
  minIntervalMs?: number

  /**
   * Enable writing task status updates back to vault files
   * When a task is marked done/cancelled in the app, update the checkbox
   * Default: true
   */
  writeBackEnabled?: boolean
}

// ============================================================================
// Task Types
// ============================================================================

export type TaskStatus = 'pending' | 'completed' | 'cancelled' | 'custom'

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'

export interface Task {
  /** Unique identifier: `<file-path>:<line-number>` */
  id: string

  /** The task title/description (stripped of metadata syntax) */
  text: string

  /** Task completion status */
  completed: boolean

  /** Source location */
  file: string

  /** Line number in file (1-indexed) */
  line: number

  /** Number of lines this task spans */
  indentLevel: number

  /** Task metadata */
  metadata: TaskMetadata

  /** Raw markdown text of the task */
  raw: string
}

export interface TaskMetadata {
  /** Tags found in task text (#tag format) */
  tags: string[]

  /** Due date (ISO 8601 if parseable) */
  dueDate?: string

  /** Priority level */
  priority?: TaskPriority

  /** Scheduled date (ISO 8601 if scheduled date found) */
  scheduled?: string
}

export interface TaskSource {
  /** Absolute or vault-relative file path */
  filePath: string

  /** Line number (1-indexed) */
  line: number

  /** Number of lines this task spans */
  lineCount: number

  /** Section heading this task appears under (if any) */
  section: string | null

  /** Block ID if defined with ^blockId syntax */
  blockId: string | null

  /** Raw markdown text of the task */
  rawText: string
}

export interface TaskDates {
  /** When the task was created (from ➕YYYY-MM-DD or [created:: ...]) */
  created: Date | null

  /** When the task is due (from 🗓️YYYY-MM-DD or [due:: ...]) */
  due: Date | null

  /** When work can start (from 🛫YYYY-MM-DD or [start:: ...]) */
  start: Date | null

  /** When work is scheduled (from ⏳YYYY-MM-DD or [scheduled:: ...]) */
  scheduled: Date | null

  /** When the task was completed (from ✅YYYY-MM-DD or [completion:: ...]) */
  completion: Date | null

  /** Last modification time from git */
  modified: Date | null
}

export interface ObsidianMetadata {
  /** Frontmatter from the file (inherited by all tasks in file) */
  frontmatter: Record<string, unknown>

  /** File-level tags */
  fileTags: string[]

  /** File creation date */
  fileCreated: Date

  /** File modification date */
  fileModified: Date

  /** File basename without extension */
  fileName: string
}

// ============================================================================
// Vault Diff Types
// ============================================================================

export interface VaultDiffResult extends ToolResult {
  timestamp: string // Current run timestamp (ISO 8601)
  since: string // Effective "since" timestamp used
  method: 'git' | 'mtime' // Detection method used
  changes: {
    modified: FileChange[]
    created: FileChange[]
    deleted: string[] // Paths only (no content available)
  }
  summary: {
    totalModified: number
    totalCreated: number
    totalDeleted: number
    /** True if modified files were truncated due to maxFiles limit */
    truncatedModified?: boolean
    /** True if created files were truncated due to maxFiles limit */
    truncatedCreated?: boolean
    /** True if deleted files were truncated due to maxFiles limit */
    truncatedDeleted?: boolean
  }
}

export interface FileChange {
  path: string // Relative to vault root
  content?: string // Only if includeContent=true
  lastModified: string // ISO 8601 timestamp
}

// ============================================================================
// Task Extraction Types
// ============================================================================

export interface TaskExtractionResult extends ToolResult {
  tasks: Task[]
  summary: {
    total: number
    byPriority: Record<string, number>
    byFile: Record<string, number>
    /** Number of tasks actually returned (may be less than total due to limit) */
    returned?: number
    /** True if results were truncated due to limit */
    truncated?: boolean
  }
  scannedFiles: number
}

// ============================================================================
// Task Diff Types
// ============================================================================

export interface TaskDiffResult extends ToolResult {
  snapshotId: string // Current snapshot ID
  baselineId: string // Snapshot compared against
  timestamp: string // ISO 8601
  changes: {
    new: Task[] // Tasks created since baseline
    completed: Task[] // Tasks marked complete
    modified: TaskChange[] // Tasks with text/metadata changes
    deleted: Task[] // Tasks removed from vault
    unchanged?: Task[] // Only if includeUnchanged=true
  }
  summary: {
    totalNew: number
    totalCompleted: number
    totalModified: number
    totalDeleted: number
    /** True if new tasks were truncated due to limit */
    truncatedNew?: boolean
    /** True if completed tasks were truncated due to limit */
    truncatedCompleted?: boolean
    /** True if modified tasks were truncated due to limit */
    truncatedModified?: boolean
    /** True if deleted tasks were truncated due to limit */
    truncatedDeleted?: boolean
  }
}

export interface TaskChange {
  before: Task
  after: Task
  changes: string[] // e.g., ["text", "dueDate", "priority"]
}

// ============================================================================
// Backlink Types
// ============================================================================

export interface BacklinkSuggestionsResult extends ToolResult {
  suggestions: BacklinkSuggestion[]
  existingLinks: string[] // Wikilinks already in content
  indexStats: {
    totalNotes: number
    totalAliases: number
    lastIndexed: string // ISO 8601
  }
}

export interface BacklinkSuggestion {
  notePath: string // Path to note
  noteTitle: string // Display title
  wikilink: string // Formatted wikilink to insert
  relevance: number // Score 0-1
  matchedTerms: string[] // Terms that triggered suggestion
  context: string // Snippet from target note
}

// ============================================================================
// Daily Note Types
// ============================================================================

export interface InjectDigestResult extends ToolResult {
  path: string // Daily note path
  created: boolean // True if note was created
  sectionCreated: boolean // True if section was created
  mode: string // Effective mode used
  bytesWritten: number
  preview: string // First 200 chars of final section
}

export interface DailyNoteResult extends ToolResult {
  path: string // Resolved daily note path
  exists: boolean // False if created on demand
  created: boolean // True if note was created
  content: string // Full content or section content (may be truncated)
  /** True if content was truncated due to maxLength limit */
  truncated?: boolean
  /** Original content length before truncation */
  originalLength?: number
  metadata: {
    created: string // ISO 8601
    modified: string // ISO 8601
    size: number // Bytes
  }
}
