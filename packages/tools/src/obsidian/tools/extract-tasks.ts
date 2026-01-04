/**
 * Extract Tasks Tool
 *
 * Parses tasks from markdown files in the vault with support for filtering
 * and comprehensive summary statistics.
 *
 * Design:
 * - Deep module: simple interface, handles complex file discovery and filtering
 * - Uses MarkdownTaskParser for actual parsing logic
 * - Supports both targeted (files list) and vault-wide extraction
 */

import { readFile } from 'node:fs/promises'
import { Glob } from 'bun'
import { resolve } from 'node:path'
import { MarkdownTaskParser } from '../parser/index.js'
import type { Task as ParserTask } from '../parser/index.js'
import type { Task, TaskExtractionResult } from '../types.js'

export interface ExtractTasksArgs {
  vaultPath: string
  files?: string[]
  includeCompleted?: boolean
  filter?: {
    tags?: string[]
    dueBefore?: string
    priority?: string[]
  }
  /** Maximum number of tasks to return (default: 100). Use to limit response size. */
  limit?: number
  /** Maximum characters for each task's raw text (default: 500). Truncates long tasks. */
  maxTaskLength?: number
}

/**
 * Extract tasks from markdown files in the vault
 *
 * @param args - Extraction arguments
 * @returns Task extraction result with tasks and summary
 */
/** Default limit for task extraction */
const DEFAULT_LIMIT = 100

/** Default max length for task raw text */
const DEFAULT_MAX_TASK_LENGTH = 500

/**
 * Extract tasks from markdown files in the vault
 *
 * @param args - Extraction arguments
 * @returns Task extraction result with tasks and summary
 */
export async function extractTasks(args: ExtractTasksArgs): Promise<TaskExtractionResult> {
  const {
    vaultPath,
    files,
    includeCompleted = false,
    filter,
    limit = DEFAULT_LIMIT,
    maxTaskLength = DEFAULT_MAX_TASK_LENGTH,
  } = args

  // Discover files to parse
  const filesToParse = await discoverFiles(vaultPath, files)

  // Parse tasks from each file
  const parser = new MarkdownTaskParser({
    includeCompleted,
  })

  const allTasks: Task[] = []
  for (const filePath of filesToParse) {
    try {
      const absolutePath = resolve(vaultPath, filePath)
      const content = await readFile(absolutePath, 'utf-8')

      // Parse tasks from file
      const parserTasks = parser.parse(filePath, content)

      // Convert parser tasks to API task format
      const tasks = parserTasks.map(convertParserTaskToApiTask)
      allTasks.push(...tasks)
    } catch (error) {
      // Gracefully handle read errors - continue with other files
      console.error(`Failed to parse ${filePath}: ${error}`)
    }
  }

  // Apply filters
  const filteredTasks = applyFilters(allTasks, filter)

  // Apply limit
  const limitedTasks = filteredTasks.slice(0, limit)

  // Truncate long task raw text to reduce response size
  const truncatedTasks = limitedTasks.map((task) => ({
    ...task,
    raw:
      task.raw.length > maxTaskLength
        ? `${task.raw.slice(0, maxTaskLength)}... [truncated]`
        : task.raw,
  }))

  // Calculate summary statistics (on full filtered set for accuracy)
  const summary = calculateSummary(filteredTasks)

  return {
    tasks: truncatedTasks,
    summary: {
      ...summary,
      // Add truncation info to summary
      returned: truncatedTasks.length,
      truncated: filteredTasks.length > limit,
    },
    scannedFiles: filesToParse.length,
  }
}

/**
 * Convert parser Task to API Task format
 *
 * The parser uses a rich internal format with separate source, dates, and metadata objects.
 * The API expects a flatter structure matching the types.ts interface.
 *
 * @param parserTask - Task from MarkdownTaskParser
 * @returns Task in API format
 */
function convertParserTaskToApiTask(parserTask: ParserTask): Task {
  return {
    id: parserTask.id,
    text: parserTask.title,
    completed: parserTask.status === 'completed',
    file: parserTask.source.filePath,
    line: parserTask.source.line,
    indentLevel: parserTask.metadata.indentLevel,
    metadata: {
      tags: parserTask.metadata.tags,
      dueDate: parserTask.dates.due?.toISOString(),
      priority: parserTask.metadata.priority ?? undefined,
      scheduled: parserTask.dates.scheduled?.toISOString(),
    },
    raw: parserTask.source.rawText,
  }
}

/**
 * Discover files to parse
 *
 * If files array is provided, use those paths.
 * Otherwise, glob all .md files in vault.
 *
 * @param vaultPath - Root path of the vault
 * @param files - Optional list of specific files to parse
 * @returns Array of file paths (relative to vault)
 */
async function discoverFiles(vaultPath: string, files?: string[]): Promise<string[]> {
  if (files && files.length > 0) {
    return files
  }

  // Glob all markdown files in vault
  const glob = new Glob('**/*.md')
  const discovered: string[] = []

  for await (const file of glob.scan({ cwd: vaultPath })) {
    // Exclude hidden directories (like .obsidian)
    if (!file.startsWith('.')) {
      discovered.push(file)
    }
  }

  return discovered
}

/**
 * Apply filters to task list
 *
 * Filters are AND-ed together (task must match all filters).
 *
 * @param tasks - Tasks to filter
 * @param filter - Filter criteria
 * @returns Filtered task list
 */
function applyFilters(
  tasks: Task[],
  filter?: {
    tags?: string[]
    dueBefore?: string
    priority?: string[]
  }
): Task[] {
  if (!filter) {
    return tasks
  }

  return tasks.filter((task) => {
    // Filter by tags (task must have ALL specified tags)
    if (filter.tags && filter.tags.length > 0) {
      const taskTags = task.metadata.tags
      const hasAllTags = filter.tags.every((tag) => {
        // Normalize tag format (remove # if present)
        const normalizedTag = tag.startsWith('#') ? tag.slice(1) : tag
        return taskTags.includes(normalizedTag)
      })
      if (!hasAllTags) {
        return false
      }
    }

    // Filter by due date
    if (filter.dueBefore) {
      const dueBeforeDate = new Date(filter.dueBefore)
      if (Number.isNaN(dueBeforeDate.getTime())) {
        // Invalid date filter - skip this filter
        console.warn(`Invalid dueBefore date: ${filter.dueBefore}`)
      } else {
        if (!task.metadata.dueDate) {
          return false
        }
        const taskDueDate = new Date(task.metadata.dueDate)
        if (taskDueDate > dueBeforeDate) {
          return false
        }
      }
    }

    // Filter by priority
    if (filter.priority && filter.priority.length > 0) {
      if (!task.metadata.priority || !filter.priority.includes(task.metadata.priority)) {
        return false
      }
    }

    return true
  })
}

/**
 * Calculate summary statistics
 *
 * @param tasks - Task list
 * @returns Summary object with counts
 */
function calculateSummary(tasks: Task[]): TaskExtractionResult['summary'] {
  const byPriority: Record<string, number> = {
    urgent: 0,
    high: 0,
    medium: 0,
    low: 0,
    none: 0,
  }

  const byFile: Record<string, number> = {}

  for (const task of tasks) {
    // Count by priority
    const priority = task.metadata.priority ?? 'none'
    byPriority[priority] = (byPriority[priority] ?? 0) + 1

    // Count by file
    const file = task.file
    byFile[file] = (byFile[file] ?? 0) + 1
  }

  return {
    total: tasks.length,
    byPriority,
    byFile,
  }
}
