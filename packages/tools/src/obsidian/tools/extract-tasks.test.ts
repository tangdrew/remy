import { describe, expect, test, beforeAll, afterAll } from 'bun:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { extractTasks } from './extract-tasks.js'
import type { ExtractTasksArgs } from './extract-tasks.js'

// Test vault setup
const TEST_VAULT_PATH = join(tmpdir(), `test-vault-${Date.now()}`)

beforeAll(async () => {
  // Create test vault
  await mkdir(TEST_VAULT_PATH, { recursive: true })

  // Create test files
  await writeFile(
    join(TEST_VAULT_PATH, 'tasks.md'),
    `# Task List

- [ ] Basic pending task
- [x] Completed task
- [ ] High priority task [priority:: high]
- [ ] Task with due date 🗓️2024-01-15
- [ ] Task with tags #work #urgent
- [ ] Low priority #personal [priority:: low]
`
  )

  await writeFile(
    join(TEST_VAULT_PATH, 'project.md'),
    `# Project Notes

## Phase 1
- [ ] Design #phase1
- [ ] Implementation #phase1 [priority:: high]

## Phase 2
- [ ] Testing #phase2
- [x] Completed phase2 task #phase2
`
  )

  await writeFile(
    join(TEST_VAULT_PATH, 'empty.md'),
    `# Empty File

No tasks here.
`
  )

  // Create nested directory
  await mkdir(join(TEST_VAULT_PATH, 'nested'), { recursive: true })
  await writeFile(
    join(TEST_VAULT_PATH, 'nested', 'deep.md'),
    `- [ ] Nested task [priority:: urgent]
- [ ] Another nested task 🗓️2024-02-01
`
  )

  // Create .obsidian directory (should be ignored)
  await mkdir(join(TEST_VAULT_PATH, '.obsidian'), { recursive: true })
  await writeFile(
    join(TEST_VAULT_PATH, '.obsidian', 'config.md'),
    `- [ ] This should be ignored
`
  )
})

afterAll(async () => {
  // Cleanup test vault
  await rm(TEST_VAULT_PATH, { recursive: true, force: true })
})

describe('extractTasks', () => {
  describe('basic extraction', () => {
    test('extracts tasks from single file', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
      })

      expect(result.scannedFiles).toBe(1)
      expect(result.tasks.length).toBeGreaterThan(0)

      // Should not include completed task
      const completedTasks = result.tasks.filter((t) => t.completed)
      expect(completedTasks).toHaveLength(0)
    })

    test('includes completed tasks when requested', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: true,
      })

      // Should include completed task
      const completedTasks = result.tasks.filter((t) => t.completed)
      expect(completedTasks.length).toBeGreaterThan(0)
    })

    test('extracts from multiple specific files', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md', 'project.md'],
        includeCompleted: false,
      })

      expect(result.scannedFiles).toBe(2)

      // Check tasks from both files are present
      const filesWithTasks = new Set(result.tasks.map((t) => t.file))
      expect(filesWithTasks.has('tasks.md')).toBe(true)
      expect(filesWithTasks.has('project.md')).toBe(true)
    })

    test('extracts from entire vault when no files specified', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
      })

      // Should scan multiple files (excluding .obsidian)
      expect(result.scannedFiles).toBeGreaterThan(2)

      // Should find tasks from nested directories
      const nestedTasks = result.tasks.filter((t) => t.file.includes('nested'))
      expect(nestedTasks.length).toBeGreaterThan(0)
    })

    test('handles files with no tasks', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['empty.md'],
        includeCompleted: false,
      })

      expect(result.scannedFiles).toBe(1)
      expect(result.tasks).toHaveLength(0)
      expect(result.summary.total).toBe(0)
    })
  })

  describe('filtering', () => {
    test('filters by single tag', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md', 'project.md'],
        includeCompleted: false,
        filter: {
          tags: ['work'],
        },
      })

      // All returned tasks should have the 'work' tag
      for (const task of result.tasks) {
        expect(task.metadata.tags).toContain('work')
      }
    })

    test('filters by multiple tags (AND logic)', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
        filter: {
          tags: ['work', 'urgent'],
        },
      })

      // All returned tasks should have BOTH tags
      for (const task of result.tasks) {
        expect(task.metadata.tags).toContain('work')
        expect(task.metadata.tags).toContain('urgent')
      }
    })

    test('normalizes tag format (with/without #)', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
        filter: {
          tags: ['#work'], // with hash
        },
      })

      // Should still match tasks (parser stores without #)
      expect(result.tasks.length).toBeGreaterThan(0)
    })

    test('filters by due date', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
        filter: {
          dueBefore: '2024-01-20',
        },
      })

      // All returned tasks should have due date before the filter
      for (const task of result.tasks) {
        if (task.metadata.dueDate) {
          expect(new Date(task.metadata.dueDate).getTime()).toBeLessThanOrEqual(
            new Date('2024-01-20').getTime()
          )
        }
      }
    })

    test('filters by priority', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
        filter: {
          priority: ['high', 'urgent'],
        },
      })

      // All returned tasks should have high or urgent priority
      for (const task of result.tasks) {
        expect(['high', 'urgent']).toContain(task.metadata.priority)
      }

      expect(result.tasks.length).toBeGreaterThan(0)
    })

    test('combines multiple filters (AND logic)', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['project.md'],
        includeCompleted: false,
        filter: {
          tags: ['phase1'],
          priority: ['high'],
        },
      })

      // All returned tasks should match all filters
      for (const task of result.tasks) {
        expect(task.metadata.tags).toContain('phase1')
        expect(task.metadata.priority).toBe('high')
      }
    })

    test('returns empty array when no tasks match filters', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
        filter: {
          tags: ['nonexistent-tag'],
        },
      })

      expect(result.tasks).toHaveLength(0)
      expect(result.summary.total).toBe(0)
    })

    test('handles invalid due date gracefully', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
        filter: {
          dueBefore: 'invalid-date',
        },
      })

      // Should not crash, but filter will be skipped
      expect(result).toBeDefined()
    })
  })

  describe('summary statistics', () => {
    test('calculates total count', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
      })

      expect(result.summary.total).toBe(result.tasks.length)
    })

    test('groups by priority', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
      })

      expect(result.summary.byPriority).toBeDefined()
      expect(typeof result.summary.byPriority.high).toBe('number')
      expect(typeof result.summary.byPriority.urgent).toBe('number')
      expect(typeof result.summary.byPriority.medium).toBe('number')
      expect(typeof result.summary.byPriority.low).toBe('number')
      expect(typeof result.summary.byPriority.none).toBe('number')

      // Sum of all priorities should equal total
      const prioritySum = Object.values(result.summary.byPriority).reduce(
        (sum, count) => sum + count,
        0
      )
      expect(prioritySum).toBe(result.summary.total)
    })

    test('groups by file', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md', 'project.md'],
        includeCompleted: false,
      })

      expect(result.summary.byFile).toBeDefined()
      expect(result.summary.byFile['tasks.md']).toBeGreaterThan(0)
      expect(result.summary.byFile['project.md']).toBeGreaterThan(0)

      // Sum of all files should equal total
      const fileSum = Object.values(result.summary.byFile).reduce((sum, count) => sum + count, 0)
      expect(fileSum).toBe(result.summary.total)
    })

    test('handles empty results', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['empty.md'],
        includeCompleted: false,
      })

      expect(result.summary.total).toBe(0)
      expect(result.summary.byPriority.none).toBe(0)
      expect(Object.keys(result.summary.byFile)).toHaveLength(0)
    })
  })

  describe('edge cases', () => {
    test('excludes hidden directories like .obsidian', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
      })

      // Should not include tasks from .obsidian directory
      const hiddenTasks = result.tasks.filter((t) => t.file.startsWith('.'))
      expect(hiddenTasks).toHaveLength(0)
    })

    test('handles nested directories', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['nested/deep.md'],
        includeCompleted: false,
      })

      expect(result.tasks.length).toBeGreaterThan(0)
      expect(result.tasks[0].file).toBe('nested/deep.md')
    })

    test('continues on file read errors', async () => {
      // Test with a mix of valid and invalid files
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md', 'nonexistent.md', 'project.md'],
        includeCompleted: false,
      })

      // Should still parse the valid files
      expect(result.scannedFiles).toBe(3)
      expect(result.tasks.length).toBeGreaterThan(0)
    })

    test('handles empty vault', async () => {
      const emptyVaultPath = join(tmpdir(), `empty-vault-${Date.now()}`)
      await mkdir(emptyVaultPath, { recursive: true })

      try {
        const result = await extractTasks({
          vaultPath: emptyVaultPath,
          includeCompleted: false,
        })

        expect(result.scannedFiles).toBe(0)
        expect(result.tasks).toHaveLength(0)
        expect(result.summary.total).toBe(0)
      } finally {
        await rm(emptyVaultPath, { recursive: true, force: true })
      }
    })
  })

  describe('task content validation', () => {
    test('preserves task metadata', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
      })

      const highPriorityTask = result.tasks.find((t) => t.metadata.priority === 'high')
      expect(highPriorityTask).toBeDefined()
      expect(highPriorityTask!.text).toContain('High priority')

      const dueDateTask = result.tasks.find((t) => t.metadata.dueDate !== undefined)
      expect(dueDateTask).toBeDefined()
      expect(dueDateTask!.metadata.dueDate).toBeDefined()
    })

    test('includes source information', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        files: ['tasks.md'],
        includeCompleted: false,
      })

      for (const task of result.tasks) {
        expect(task.file).toBe('tasks.md')
        expect(task.line).toBeGreaterThan(0)
        expect(task.raw).toBeDefined()
        expect(task.raw).toContain('- [')
      }
    })

    test('generates unique task IDs', async () => {
      const result = await extractTasks({
        vaultPath: TEST_VAULT_PATH,
        includeCompleted: false,
      })

      const ids = new Set(result.tasks.map((t) => t.id))
      expect(ids.size).toBe(result.tasks.length)

      // IDs should follow format: filepath:line
      for (const task of result.tasks) {
        expect(task.id).toMatch(/^.+:\d+$/)
        expect(task.id).toContain(task.file)
      }
    })
  })
})
