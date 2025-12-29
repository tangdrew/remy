/**
 * Tests for diff-tasks tool
 *
 * Tests snapshot-based task comparison functionality.
 * Follows TDD approach with comprehensive edge case coverage.
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test'
import { rm, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Task } from '../parser/task-parser'
import { diffTasks, createSnapshot, loadSnapshot, type DiffTasksInput } from './diff-tasks'

const TEST_CACHE_DIR = resolve(import.meta.dir, '.test-cache')

/**
 * Helper to create a test task
 */
function createTask(overrides: Partial<Task> = {}): Task {
  const defaults: Task = {
    id: 'test.md:1',
    title: 'Test task',
    status: 'pending',
    source: {
      filePath: 'test.md',
      line: 1,
      lineCount: 1,
      section: null,
      blockId: null,
      rawText: '- [ ] Test task',
    },
    dates: {
      created: null,
      due: null,
      start: null,
      scheduled: null,
      completion: null,
      modified: null,
    },
    metadata: {
      priority: null,
      tags: [],
      links: [],
      parentLine: null,
      childLines: [],
      indentLevel: 0,
    },
    obsidian: {
      frontmatter: {},
      fileTags: [],
      fileCreated: new Date('2025-01-01'),
      fileModified: new Date('2025-01-01'),
      fileName: 'test',
    },
    customFields: {},
  }

  return { ...defaults, ...overrides }
}

describe('diff-tasks', () => {
  beforeEach(async () => {
    // Clean up test cache directory
    await rm(TEST_CACHE_DIR, { recursive: true, force: true })
    await mkdir(TEST_CACHE_DIR, { recursive: true })
  })

  afterEach(async () => {
    // Clean up test cache directory
    await rm(TEST_CACHE_DIR, { recursive: true, force: true })
  })

  describe('createSnapshot', () => {
    test('creates snapshot file with timestamp and hash', async () => {
      const tasks: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Task 1' }),
        createTask({ id: 'file1.md:2', title: 'Task 2' }),
      ]

      const snapshotId = await createSnapshot(tasks, TEST_CACHE_DIR)

      expect(snapshotId).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[a-f0-9]+$/)
    })

    test('creates snapshots directory if it does not exist', async () => {
      const nonExistentDir = resolve(TEST_CACHE_DIR, 'new-dir')
      const tasks: Task[] = [createTask()]

      const snapshotId = await createSnapshot(tasks, nonExistentDir)

      expect(snapshotId).toBeDefined()
      const loaded = await loadSnapshot(snapshotId, nonExistentDir)
      expect(loaded).toHaveLength(1)
    })

    test('creates latest.json symlink to most recent snapshot', async () => {
      const tasks1: Task[] = [createTask({ id: 'file1.md:1' })]
      const tasks2: Task[] = [createTask({ id: 'file1.md:2' })]

      await createSnapshot(tasks1, TEST_CACHE_DIR)
      await new Promise((resolve) => setTimeout(resolve, 10)) // Ensure different timestamp
      const snapshot2 = await createSnapshot(tasks2, TEST_CACHE_DIR)

      const latestTasks = await loadSnapshot('latest', TEST_CACHE_DIR)
      expect(latestTasks).toHaveLength(1)
      expect(latestTasks[0].id).toBe('file1.md:2')
    })

    test('handles empty task list', async () => {
      const snapshotId = await createSnapshot([], TEST_CACHE_DIR)

      const loaded = await loadSnapshot(snapshotId, TEST_CACHE_DIR)
      expect(loaded).toHaveLength(0)
    })
  })

  describe('loadSnapshot', () => {
    test('loads snapshot by exact ID', async () => {
      const tasks: Task[] = [createTask({ id: 'file1.md:1', title: 'Original task' })]
      const snapshotId = await createSnapshot(tasks, TEST_CACHE_DIR)

      const loaded = await loadSnapshot(snapshotId, TEST_CACHE_DIR)

      expect(loaded).toHaveLength(1)
      expect(loaded[0].title).toBe('Original task')
    })

    test('loads latest snapshot when "latest" is specified', async () => {
      const tasks: Task[] = [createTask({ id: 'file1.md:1', title: 'Latest task' })]
      await createSnapshot(tasks, TEST_CACHE_DIR)

      const loaded = await loadSnapshot('latest', TEST_CACHE_DIR)

      expect(loaded).toHaveLength(1)
      expect(loaded[0].title).toBe('Latest task')
    })

    test('throws error when snapshot does not exist', async () => {
      await expect(loadSnapshot('nonexistent', TEST_CACHE_DIR)).rejects.toThrow()
    })

    test('throws error when latest.json does not exist', async () => {
      await expect(loadSnapshot('latest', TEST_CACHE_DIR)).rejects.toThrow()
    })
  })

  describe('diffTasks - first run (no baseline)', () => {
    test('treats all tasks as new when no baseline exists', async () => {
      const currentTasks: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Task 1' }),
        createTask({ id: 'file1.md:2', title: 'Task 2' }),
      ]

      const result = await diffTasks({
        currentTasks,
        cacheDir: TEST_CACHE_DIR,
        createSnapshot: true,
      })

      expect(result.success).toBe(true)
      expect(result.changes.new).toHaveLength(2)
      expect(result.changes.completed).toHaveLength(0)
      expect(result.changes.modified).toHaveLength(0)
      expect(result.changes.deleted).toHaveLength(0)
      expect(result.summary.totalNew).toBe(2)
      expect(result.baselineId).toBe('none')
    })

    test('creates snapshot on first run when createSnapshot=true', async () => {
      const currentTasks: Task[] = [createTask({ id: 'file1.md:1' })]

      await diffTasks({
        currentTasks,
        cacheDir: TEST_CACHE_DIR,
        createSnapshot: true,
      })

      // Verify snapshot was created by loading it
      const loaded = await loadSnapshot('latest', TEST_CACHE_DIR)
      expect(loaded).toHaveLength(1)
    })
  })

  describe('diffTasks - detecting new tasks', () => {
    test('detects tasks added since baseline', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1', title: 'Existing' })]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Existing' }),
        createTask({ id: 'file1.md:2', title: 'New task' }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.new).toHaveLength(1)
      expect(result.changes.new[0].title).toBe('New task')
      expect(result.summary.totalNew).toBe(1)
    })
  })

  describe('diffTasks - detecting completed tasks', () => {
    test('detects tasks marked complete since baseline', async () => {
      const baseline: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Task to complete', status: 'pending' }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Task to complete', status: 'completed' }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.completed).toHaveLength(1)
      expect(result.changes.completed[0].title).toBe('Task to complete')
      expect(result.summary.totalCompleted).toBe(1)
    })

    test('detects tasks marked uncompleted (moved to modified)', async () => {
      const baseline: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Was completed', status: 'completed' }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Was completed', status: 'pending' }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      // Uncompleted tasks should appear in modified, not completed
      expect(result.changes.completed).toHaveLength(0)
      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].changes).toContain('status')
    })
  })

  describe('diffTasks - detecting deleted tasks', () => {
    test('detects tasks removed since baseline', async () => {
      const baseline: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Will be deleted' }),
        createTask({ id: 'file1.md:2', title: 'Will remain' }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:2', title: 'Will remain' })]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.deleted).toHaveLength(1)
      expect(result.changes.deleted[0].title).toBe('Will be deleted')
      expect(result.summary.totalDeleted).toBe(1)
    })
  })

  describe('diffTasks - detecting modified tasks', () => {
    test('detects title changes', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1', title: 'Old title' })]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:1', title: 'New title' })]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].changes).toContain('title')
      expect(result.changes.modified[0].before.title).toBe('Old title')
      expect(result.changes.modified[0].after.title).toBe('New title')
    })

    test('detects priority changes', async () => {
      const baseline: Task[] = [
        createTask({
          id: 'file1.md:1',
          metadata: {
            priority: 'low',
            tags: [],
            links: [],
            parentLine: null,
            childLines: [],
            indentLevel: 0,
          },
        }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({
          id: 'file1.md:1',
          metadata: {
            priority: 'high',
            tags: [],
            links: [],
            parentLine: null,
            childLines: [],
            indentLevel: 0,
          },
        }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].changes).toContain('metadata.priority')
    })

    test('detects due date changes', async () => {
      const baseline: Task[] = [
        createTask({
          id: 'file1.md:1',
          dates: {
            created: null,
            due: new Date('2025-01-01'),
            start: null,
            scheduled: null,
            completion: null,
            modified: null,
          },
        }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({
          id: 'file1.md:1',
          dates: {
            created: null,
            due: new Date('2025-01-15'),
            start: null,
            scheduled: null,
            completion: null,
            modified: null,
          },
        }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].changes).toContain('dates.due')
    })

    test('detects tag changes', async () => {
      const baseline: Task[] = [
        createTask({
          id: 'file1.md:1',
          metadata: {
            priority: null,
            tags: ['tag1'],
            links: [],
            parentLine: null,
            childLines: [],
            indentLevel: 0,
          },
        }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({
          id: 'file1.md:1',
          metadata: {
            priority: null,
            tags: ['tag1', 'tag2'],
            links: [],
            parentLine: null,
            childLines: [],
            indentLevel: 0,
          },
        }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].changes).toContain('metadata.tags')
    })
  })

  describe('diffTasks - includeUnchanged option', () => {
    test('includes unchanged tasks when includeUnchanged=true', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1', title: 'Unchanged' })]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:1', title: 'Unchanged' })]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
        includeUnchanged: true,
      })

      expect(result.changes.unchanged).toBeDefined()
      expect(result.changes.unchanged).toHaveLength(1)
      expect(result.changes.unchanged![0].title).toBe('Unchanged')
    })

    test('excludes unchanged tasks when includeUnchanged=false', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1', title: 'Unchanged' })]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:1', title: 'Unchanged' })]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
        includeUnchanged: false,
      })

      expect(result.changes.unchanged).toBeUndefined()
    })
  })

  describe('diffTasks - snapshot creation', () => {
    test('creates new snapshot when createSnapshot=true (default)', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1' })]
      await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:1' }), createTask({ id: 'file1.md:2' })]

      await diffTasks({
        currentTasks: current,
        baseline: 'latest',
        cacheDir: TEST_CACHE_DIR,
        createSnapshot: true,
      })

      // Latest snapshot should now contain 2 tasks
      const latest = await loadSnapshot('latest', TEST_CACHE_DIR)
      expect(latest).toHaveLength(2)
    })

    test('does not create snapshot when createSnapshot=false', async () => {
      const baseline: Task[] = [createTask({ id: 'file1.md:1' })]
      await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [createTask({ id: 'file1.md:1' }), createTask({ id: 'file1.md:2' })]

      await diffTasks({
        currentTasks: current,
        baseline: 'latest',
        cacheDir: TEST_CACHE_DIR,
        createSnapshot: false,
      })

      // Latest snapshot should still contain only 1 task
      const latest = await loadSnapshot('latest', TEST_CACHE_DIR)
      expect(latest).toHaveLength(1)
    })
  })

  describe('diffTasks - complex scenarios', () => {
    test('handles multiple change types in single diff', async () => {
      const baseline: Task[] = [
        createTask({ id: 'file1.md:1', title: 'Will be deleted' }),
        createTask({ id: 'file1.md:2', title: 'Will be modified', status: 'pending' }),
        createTask({ id: 'file1.md:3', title: 'Will be completed', status: 'pending' }),
        createTask({ id: 'file1.md:4', title: 'Unchanged' }),
      ]
      const baselineId = await createSnapshot(baseline, TEST_CACHE_DIR)

      const current: Task[] = [
        createTask({ id: 'file1.md:2', title: 'Was modified', status: 'pending' }),
        createTask({ id: 'file1.md:3', title: 'Will be completed', status: 'completed' }),
        createTask({ id: 'file1.md:4', title: 'Unchanged' }),
        createTask({ id: 'file1.md:5', title: 'New task' }),
      ]

      const result = await diffTasks({
        currentTasks: current,
        baseline: baselineId,
        cacheDir: TEST_CACHE_DIR,
      })

      expect(result.changes.new).toHaveLength(1)
      expect(result.changes.completed).toHaveLength(1)
      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.deleted).toHaveLength(1)
      expect(result.summary.totalNew).toBe(1)
      expect(result.summary.totalCompleted).toBe(1)
      expect(result.summary.totalModified).toBe(1)
      expect(result.summary.totalDeleted).toBe(1)
    })
  })
})
