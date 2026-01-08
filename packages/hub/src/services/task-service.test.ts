/**
 * Task Service Tests
 *
 * Tests for the task service with Obsidian write-back integration.
 * Uses PGlite for in-memory Postgres testing.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createTestDatabase, cleanTestDatabase, type TestDatabase } from '../db/test-utils'
import { setTasksDatabase, createTask, getTask } from '../db/queries/tasks'
import {
  initTaskService,
  getSyncEngine,
  updateTaskWithWriteBack,
  completeTask,
  cancelTask,
} from './task-service'
import type { ObsidianConfig } from '@remy/tools/obsidian/types'

const TEST_DIR = '.data/test-task-service'
const TEST_VAULT_PATH = `${TEST_DIR}/vault`

let db: TestDatabase

/**
 * Helper to create a test markdown file with tasks
 */
async function createTestMarkdownFile(relativePath: string, content: string): Promise<string> {
  const fullPath = join(TEST_VAULT_PATH, relativePath)
  const dir = fullPath.substring(0, fullPath.lastIndexOf('/'))
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true })
  }
  await writeFile(fullPath, content, 'utf-8')
  return fullPath
}

/**
 * Helper to read a test markdown file
 */
async function readTestMarkdownFile(relativePath: string): Promise<string> {
  const fullPath = join(TEST_VAULT_PATH, relativePath)
  return readFile(fullPath, 'utf-8')
}

/**
 * Create test Obsidian config
 */
function createTestObsidianConfig(): ObsidianConfig {
  return {
    vaultPath: TEST_VAULT_PATH,
    taskSync: {
      enabled: true,
      watchPatterns: ['**/*.md'],
      ignorePatterns: ['.obsidian/**', '.git/**'],
      writeBackEnabled: true,
    },
  }
}

beforeAll(async () => {
  // Clean up any existing test directory
  if (existsSync(TEST_DIR)) {
    await rm(TEST_DIR, { recursive: true })
  }

  // Create test directories
  await mkdir(TEST_DIR, { recursive: true })
  await mkdir(TEST_VAULT_PATH, { recursive: true })

  // Create in-memory PGlite database with schema
  db = await createTestDatabase()

  // Set global database for task queries (cast to any for type compatibility)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setTasksDatabase(db as any)

  // Initialize task service with Obsidian config
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initTaskService(createTestObsidianConfig(), db as any)
})

afterAll(async () => {
  // Clean up test directory
  if (existsSync(TEST_DIR)) {
    await rm(TEST_DIR, { recursive: true })
  }
})

afterEach(async () => {
  // Clean up vault files between tests
  if (existsSync(TEST_VAULT_PATH)) {
    await rm(TEST_VAULT_PATH, { recursive: true })
    await mkdir(TEST_VAULT_PATH, { recursive: true })
  }
})

describe('Task Service', () => {
  describe('initTaskService', () => {
    test('should initialize sync engine with valid config', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      initTaskService(createTestObsidianConfig(), db as any)
      const engine = getSyncEngine()
      expect(engine).not.toBeNull()
    })

    test('should handle null config gracefully', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      initTaskService(null, db as any)
      const engine = getSyncEngine()
      expect(engine).toBeNull()

      // Re-initialize for other tests
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      initTaskService(createTestObsidianConfig(), db as any)
    })
  })

  describe('updateTaskWithWriteBack', () => {
    test('should update task and write back when status changes to done', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Service test task
`
      const filePath = await createTestMarkdownFile('tasks/service.md', content)

      const task = await createTask({
        title: 'Service test task',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'svc123',
        status: 'inbox',
      })

      // Act
      const updatedTask = await updateTaskWithWriteBack(task.id, { status: 'done' })

      // Assert: Task updated in database
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('done')
      expect(updatedTask!.completedAt).not.toBeNull()

      // Assert: File updated
      const fileContent = await readTestMarkdownFile('tasks/service.md')
      expect(fileContent).toContain('- [x] Service test task')
    })

    test('should update task without write-back for non-completion status', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Progress task
`
      const filePath = await createTestMarkdownFile('tasks/progress.md', content)

      const task = await createTask({
        title: 'Progress task',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'prog456',
        status: 'inbox',
      })

      // Act
      const updatedTask = await updateTaskWithWriteBack(task.id, { status: 'in_progress' })

      // Assert: Task updated in database
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('in_progress')

      // Assert: File NOT updated (still has [ ])
      const fileContent = await readTestMarkdownFile('tasks/progress.md')
      expect(fileContent).toContain('- [ ] Progress task')
    })

    test('should return null for non-existent task', async () => {
      const result = await updateTaskWithWriteBack('nonexistent', { status: 'done' })
      expect(result).toBeNull()
    })
  })

  describe('completeTask', () => {
    test('should mark task as done and write back to Obsidian', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Complete me
`
      const filePath = await createTestMarkdownFile('tasks/complete.md', content)

      const task = await createTask({
        title: 'Complete me',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'comp789',
        status: 'inbox',
      })

      // Act
      const updatedTask = await completeTask(task.id)

      // Assert
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('done')

      const fileContent = await readTestMarkdownFile('tasks/complete.md')
      expect(fileContent).toContain('- [x] Complete me')
    })

    test('should append completion notes to description', async () => {
      // Arrange
      const task = await createTask({
        title: 'Task with notes',
        source: 'web',
        description: 'Original description',
        status: 'inbox',
      })

      // Act
      const updatedTask = await completeTask(task.id, 'Finished early!')

      // Assert
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.description).toContain('Original description')
      expect(updatedTask!.description).toContain('Completion notes: Finished early!')
    })
  })

  describe('cancelTask', () => {
    test('should mark task as cancelled and write back to Obsidian', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Cancel me
`
      const filePath = await createTestMarkdownFile('tasks/cancel.md', content)

      const task = await createTask({
        title: 'Cancel me',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'canc012',
        status: 'inbox',
      })

      // Act
      const updatedTask = await cancelTask(task.id)

      // Assert
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('cancelled')

      const fileContent = await readTestMarkdownFile('tasks/cancel.md')
      expect(fileContent).toContain('- [-] Cancel me')
    })

    test('should append cancellation reason to description', async () => {
      // Arrange
      const task = await createTask({
        title: 'Task to cancel',
        source: 'web',
        status: 'inbox',
      })

      // Act
      const updatedTask = await cancelTask(task.id, 'No longer needed')

      // Assert
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.description).toContain('Cancellation reason: No longer needed')
    })
  })

  describe('Loop Prevention Integration', () => {
    test('should add file to pendingWrites after write-back', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Loop test
`
      const filePath = await createTestMarkdownFile('tasks/looptest.md', content)

      const task = await createTask({
        title: 'Loop test',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'loop345',
        status: 'inbox',
      })

      // Act
      await completeTask(task.id)

      // Assert: File should be in pendingWrites
      const engine = getSyncEngine()
      expect(engine).not.toBeNull()
      const pendingWrites = engine!.getPendingWrites()
      expect(pendingWrites).toContain(filePath)
    })
  })
})
