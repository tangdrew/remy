/**
 * Task Diff Tool for Obsidian
 *
 * Compares current task state against snapshots to detect changes.
 * Implements snapshot-based comparison with support for:
 * - New, completed, modified, and deleted tasks
 * - Snapshot creation and loading
 * - Change detection across all task fields
 *
 * Design principles:
 * - Deep module: simple interface, complex change detection
 * - Stateless: all state in snapshots on disk
 * - Performance: efficient diff algorithm using Map lookups
 */

import { mkdir, readFile, writeFile, symlink, unlink, access } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { Task } from '../parser/task-parser'
import type { TaskChange } from '../types'

/**
 * Input parameters for diffTasks
 */
export interface DiffTasksInput {
  /** Current tasks to compare */
  currentTasks: Task[]

  /** Baseline snapshot ID to compare against (default: "latest") */
  baseline?: string

  /** Cache directory for snapshots */
  cacheDir: string

  /** Create new snapshot after diff (default: true) */
  createSnapshot?: boolean

  /** Include unchanged tasks in result (default: false) */
  includeUnchanged?: boolean

  /** Maximum tasks to return per change category (default: 50). Use to limit response size. */
  maxPerCategory?: number

  /** Maximum characters for task raw text (default: 500). Truncates long tasks. */
  maxTaskLength?: number
}

/**
 * Snapshot directory within cache
 */
const SNAPSHOT_DIR = 'task-snapshots'
const LATEST_SYMLINK = 'latest.json'

/**
 * Task diff result structure
 */
export interface TaskDiffResult {
  success: boolean
  snapshotId: string
  baselineId: string
  timestamp: string
  changes: {
    new: Task[]
    completed: Task[]
    modified: TaskChange[]
    deleted: Task[]
    unchanged?: Task[]
  }
  summary: {
    totalNew: number
    totalCompleted: number
    totalModified: number
    totalDeleted: number
    truncatedNew?: boolean
    truncatedCompleted?: boolean
    truncatedModified?: boolean
    truncatedDeleted?: boolean
  }
}

/**
 * Compare current tasks against a baseline snapshot
 *
 * @param input - Diff input parameters
 * @returns Task diff result with detected changes
 */
/** Default max tasks per category */
const DEFAULT_MAX_PER_CATEGORY = 50

/** Default max task raw text length */
const DEFAULT_MAX_TASK_LENGTH = 500

export async function diffTasks(input: DiffTasksInput): Promise<TaskDiffResult> {
  const {
    currentTasks,
    baseline,
    cacheDir,
    createSnapshot: shouldCreateSnapshot = true,
    includeUnchanged = false,
    maxPerCategory = DEFAULT_MAX_PER_CATEGORY,
    maxTaskLength = DEFAULT_MAX_TASK_LENGTH,
  } = input

  const snapshotDir = resolve(cacheDir, SNAPSHOT_DIR)
  const timestamp = new Date().toISOString()

  // Load baseline snapshot (if exists)
  let baselineTasks: Task[] = []
  let baselineId = 'none'

  if (baseline) {
    try {
      baselineTasks = await loadSnapshot(baseline, cacheDir)
      baselineId = baseline
    } catch (error) {
      // If baseline doesn't exist, treat as first run
      baselineTasks = []
      baselineId = 'none'
    }
  } else {
    // Try to load latest snapshot
    try {
      baselineTasks = await loadSnapshot('latest', cacheDir)
      baselineId = 'latest'
    } catch (error) {
      // No baseline exists - first run
      baselineTasks = []
      baselineId = 'none'
    }
  }

  // Perform diff
  const changes = detectChanges(baselineTasks, currentTasks, includeUnchanged)

  // Create new snapshot if requested
  let snapshotId = 'none'
  if (shouldCreateSnapshot) {
    snapshotId = await createSnapshot(currentTasks, cacheDir)
  }

  // Apply limits and truncation to reduce response size
  const limitedChanges = {
    new: limitAndTruncateTasks(changes.new, maxPerCategory, maxTaskLength),
    completed: limitAndTruncateTasks(changes.completed, maxPerCategory, maxTaskLength),
    modified: changes.modified.slice(0, maxPerCategory).map((change) => ({
      ...change,
      before: truncateTask(change.before, maxTaskLength),
      after: truncateTask(change.after, maxTaskLength),
    })),
    deleted: limitAndTruncateTasks(changes.deleted, maxPerCategory, maxTaskLength),
    ...(changes.unchanged && {
      unchanged: limitAndTruncateTasks(changes.unchanged, maxPerCategory, maxTaskLength),
    }),
  }

  return {
    success: true,
    snapshotId,
    baselineId,
    timestamp,
    changes: limitedChanges,
    summary: {
      totalNew: changes.new.length,
      totalCompleted: changes.completed.length,
      totalModified: changes.modified.length,
      totalDeleted: changes.deleted.length,
      // Add truncation info
      truncatedNew: changes.new.length > maxPerCategory,
      truncatedCompleted: changes.completed.length > maxPerCategory,
      truncatedModified: changes.modified.length > maxPerCategory,
      truncatedDeleted: changes.deleted.length > maxPerCategory,
    },
  }
}

/**
 * Truncate task raw text if needed
 * Handles both Parser Task type (source.rawText) and API Task type (raw)
 */
function truncateTask(task: Task, maxLength: number): Task {
  // Handle Parser Task type with source.rawText
  if (task.source?.rawText) {
    if (task.source.rawText.length <= maxLength) {
      return task
    }
    return {
      ...task,
      source: {
        ...task.source,
        rawText: `${task.source.rawText.slice(0, maxLength)}... [truncated]`,
      },
    }
  }

  // Handle API Task type with raw (if passed through index.ts)
  const taskAny = task as any
  if (taskAny.raw && typeof taskAny.raw === 'string') {
    if (taskAny.raw.length <= maxLength) {
      return task
    }
    return {
      ...task,
      raw: `${taskAny.raw.slice(0, maxLength)}... [truncated]`,
    } as Task
  }

  return task
}

/**
 * Limit and truncate a list of tasks
 */
function limitAndTruncateTasks(tasks: Task[], limit: number, maxLength: number): Task[] {
  return tasks.slice(0, limit).map((task) => truncateTask(task, maxLength))
}

/**
 * Detect changes between baseline and current tasks
 */
function detectChanges(
  baselineTasks: Task[],
  currentTasks: Task[],
  includeUnchanged: boolean
): {
  new: Task[]
  completed: Task[]
  modified: TaskChange[]
  deleted: Task[]
  unchanged?: Task[]
} {
  // Build lookup maps
  const baselineMap = new Map<string, Task>()
  for (const task of baselineTasks) {
    baselineMap.set(task.id, task)
  }

  const currentMap = new Map<string, Task>()
  for (const task of currentTasks) {
    currentMap.set(task.id, task)
  }

  const newTasks: Task[] = []
  const completedTasks: Task[] = []
  const modifiedTasks: TaskChange[] = []
  const unchangedTasks: Task[] = []

  // Find new, completed, modified, and unchanged tasks
  for (const current of currentTasks) {
    const baseline = baselineMap.get(current.id)

    if (!baseline) {
      // New task
      newTasks.push(current)
    } else {
      // Check if completed
      if (baseline.status !== 'completed' && current.status === 'completed') {
        completedTasks.push(current)
      } else {
        // Check for modifications
        const changes = findChanges(baseline, current)
        if (changes.length > 0) {
          modifiedTasks.push({
            before: baseline,
            after: current,
            changes,
          })
        } else if (includeUnchanged) {
          unchangedTasks.push(current)
        }
      }
    }
  }

  // Find deleted tasks
  const deletedTasks: Task[] = []
  for (const baseline of baselineTasks) {
    if (!currentMap.has(baseline.id)) {
      deletedTasks.push(baseline)
    }
  }

  const result: {
    new: Task[]
    completed: Task[]
    modified: TaskChange[]
    deleted: Task[]
    unchanged?: Task[]
  } = {
    new: newTasks,
    completed: completedTasks,
    modified: modifiedTasks,
    deleted: deletedTasks,
  }

  if (includeUnchanged) {
    result.unchanged = unchangedTasks
  }

  return result
}

/**
 * Find specific fields that changed between two tasks
 */
function findChanges(before: Task, after: Task): string[] {
  const changes: string[] = []

  // Compare title
  if (before.title !== after.title) {
    changes.push('title')
  }

  // Compare status
  if (before.status !== after.status) {
    changes.push('status')
  }

  // Compare dates
  if (!areDatesEqual(before.dates.due, after.dates.due)) {
    changes.push('dates.due')
  }
  if (!areDatesEqual(before.dates.start, after.dates.start)) {
    changes.push('dates.start')
  }
  if (!areDatesEqual(before.dates.scheduled, after.dates.scheduled)) {
    changes.push('dates.scheduled')
  }
  if (!areDatesEqual(before.dates.created, after.dates.created)) {
    changes.push('dates.created')
  }
  if (!areDatesEqual(before.dates.completion, after.dates.completion)) {
    changes.push('dates.completion')
  }

  // Compare metadata
  if (before.metadata.priority !== after.metadata.priority) {
    changes.push('metadata.priority')
  }

  if (!areArraysEqual(before.metadata.tags, after.metadata.tags)) {
    changes.push('metadata.tags')
  }

  if (!areArraysEqual(before.metadata.links, after.metadata.links)) {
    changes.push('metadata.links')
  }

  if (before.metadata.indentLevel !== after.metadata.indentLevel) {
    changes.push('metadata.indentLevel')
  }

  // Compare raw text
  if (before.source.rawText !== after.source.rawText) {
    changes.push('source.rawText')
  }

  return changes
}

/**
 * Compare two dates for equality
 */
function areDatesEqual(date1: Date | null, date2: Date | null): boolean {
  if (date1 === null && date2 === null) return true
  if (date1 === null || date2 === null) return false
  return date1.getTime() === date2.getTime()
}

/**
 * Compare two arrays for equality
 */
function areArraysEqual<T>(arr1: T[], arr2: T[]): boolean {
  if (arr1.length !== arr2.length) return false
  for (let i = 0; i < arr1.length; i++) {
    if (arr1[i] !== arr2[i]) return false
  }
  return true
}

/**
 * Create a snapshot of current tasks
 *
 * @param tasks - Tasks to snapshot
 * @param cacheDir - Cache directory root
 * @returns Snapshot ID
 */
export async function createSnapshot(tasks: Task[], cacheDir: string): Promise<string> {
  const snapshotDir = resolve(cacheDir, SNAPSHOT_DIR)

  // Ensure snapshot directory exists
  await mkdir(snapshotDir, { recursive: true })

  // Generate snapshot ID: timestamp-hash
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const hash = createHash('sha256').update(JSON.stringify(tasks)).digest('hex').slice(0, 8)
  const snapshotId = `${timestamp}-${hash}`

  // Write snapshot file
  const snapshotPath = resolve(snapshotDir, `${snapshotId}.json`)
  const content = JSON.stringify(tasks, null, 2)
  await writeFile(snapshotPath, content, 'utf-8')

  // Update latest symlink
  const latestPath = resolve(snapshotDir, LATEST_SYMLINK)

  // Remove existing symlink if it exists
  try {
    await unlink(latestPath)
  } catch (error) {
    // Ignore error if symlink doesn't exist
  }

  // Create new symlink
  await symlink(`${snapshotId}.json`, latestPath)

  return snapshotId
}

/**
 * Load a snapshot by ID
 *
 * @param snapshotId - Snapshot ID or "latest"
 * @param cacheDir - Cache directory root
 * @returns Tasks from snapshot
 */
export async function loadSnapshot(snapshotId: string, cacheDir: string): Promise<Task[]> {
  const snapshotDir = resolve(cacheDir, SNAPSHOT_DIR)

  let filePath: string
  if (snapshotId === 'latest') {
    filePath = resolve(snapshotDir, LATEST_SYMLINK)
  } else {
    filePath = resolve(snapshotDir, `${snapshotId}.json`)
  }

  // Check if file exists
  try {
    await access(filePath)
  } catch (error) {
    throw new Error(`Snapshot not found: ${snapshotId}`)
  }

  // Read and parse snapshot
  const content = await readFile(filePath, 'utf-8')
  const tasks = JSON.parse(content)

  // Restore Date objects from ISO strings
  return tasks.map((task: any) => ({
    ...task,
    dates: {
      created: task.dates.created ? new Date(task.dates.created) : null,
      due: task.dates.due ? new Date(task.dates.due) : null,
      start: task.dates.start ? new Date(task.dates.start) : null,
      scheduled: task.dates.scheduled ? new Date(task.dates.scheduled) : null,
      completion: task.dates.completion ? new Date(task.dates.completion) : null,
      modified: task.dates.modified ? new Date(task.dates.modified) : null,
    },
    obsidian: {
      ...task.obsidian,
      fileCreated: new Date(task.obsidian.fileCreated),
      fileModified: new Date(task.obsidian.fileModified),
    },
  }))
}
