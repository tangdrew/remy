/**
 * Obsidian Tasks Sync Engine Tests
 *
 * TDD tests for bidirectional sync, focusing on:
 * 1. Write-back when task is marked done/cancelled
 * 2. Loop prevention (don't re-sync files we just wrote)
 * 3. Integration with task update flow
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { HubDatabase } from '../../db/drizzle-client'
import { createDrizzleDatabase } from '../../db/drizzle-client'
import { runMigrations } from '../../db/drizzle-migrate'
import { setTasksDatabase, createTask, getTask, updateTask } from '../../db/queries/tasks'
import { ObsidianTasksSyncEngine, type SyncEngineConfig } from './sync'

const TEST_DIR = '.data/test-obsidian-sync'
const TEST_DB_PATH = `${TEST_DIR}/test.db`
const TEST_VAULT_PATH = `${TEST_DIR}/vault`

let db: HubDatabase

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
 * Create a test sync engine config
 */
function createTestConfig(): SyncEngineConfig {
  return {
    vaultPath: TEST_VAULT_PATH,
    watchPatterns: ['**/*.md'],
    ignorePatterns: ['.obsidian/**', '.git/**'],
    writeBackEnabled: true,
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

  // Run migrations to create schema
  await runMigrations({ dbPath: TEST_DB_PATH, verbose: false })

  // Create database connection
  db = createDrizzleDatabase(TEST_DB_PATH)

  // Set global database for task queries
  setTasksDatabase(db)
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

describe('ObsidianTasksSyncEngine - Write-back', () => {
  describe('writeBackCompletion', () => {
    test('should update checkbox from [ ] to [x] when task is marked done', async () => {
      // Arrange: Create a markdown file with an incomplete task
      const content = `# Daily Tasks

- [ ] Buy groceries
- [ ] Call mom
`
      const filePath = await createTestMarkdownFile('tasks/daily.md', content)

      // Create a task in the database that references this file
      const task = await createTask({
        title: 'Buy groceries',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'abc123',
        status: 'inbox',
      })

      // Act: Write back completion
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert: File should be updated
      expect(result).toBe(true)
      const updatedContent = await readTestMarkdownFile('tasks/daily.md')
      expect(updatedContent).toContain('- [x] Buy groceries')
      expect(updatedContent).toContain('- [ ] Call mom') // Other tasks unchanged
    })

    test('should update checkbox from [ ] to [-] when task is cancelled', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Important meeting
`
      const filePath = await createTestMarkdownFile('tasks/work.md', content)

      const task = await createTask({
        title: 'Important meeting',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'def456',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'cancelled')

      // Assert
      expect(result).toBe(true)
      const updatedContent = await readTestMarkdownFile('tasks/work.md')
      expect(updatedContent).toContain('- [-] Important meeting')
    })

    test('should NOT write back for non-completion status changes', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Review PR
`
      const filePath = await createTestMarkdownFile('tasks/dev.md', content)

      const task = await createTask({
        title: 'Review PR',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'ghi789',
        status: 'inbox',
      })

      // Act: Change to in_progress (not a completion status)
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'in_progress')

      // Assert: File should NOT be updated
      expect(result).toBe(false)
      const updatedContent = await readTestMarkdownFile('tasks/dev.md')
      expect(updatedContent).toContain('- [ ] Review PR')
    })

    test('should NOT write back for non-obsidian tasks', async () => {
      // Arrange: Create a task that didn't come from Obsidian
      const task = await createTask({
        title: 'Web created task',
        source: 'web',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert
      expect(result).toBe(false)
    })

    test('should NOT write back when writeBackEnabled is false', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Should not change
`
      const filePath = await createTestMarkdownFile('tasks/frozen.md', content)

      const task = await createTask({
        title: 'Should not change',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'jkl012',
        status: 'inbox',
      })

      // Act: Use config with writeBackEnabled = false
      const config: SyncEngineConfig = {
        ...createTestConfig(),
        writeBackEnabled: false,
      }
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert
      expect(result).toBe(false)
      const updatedContent = await readTestMarkdownFile('tasks/frozen.md')
      expect(updatedContent).toContain('- [ ] Should not change')
    })

    test('should preserve indentation when updating checkbox', async () => {
      // Arrange: Create a nested task with indentation
      const content = `# Project Tasks

- [ ] Main task
  - [ ] Subtask 1
    - [ ] Sub-subtask
  - [ ] Subtask 2
`
      const filePath = await createTestMarkdownFile('tasks/project.md', content)

      // Create task for the indented subtask (line 5)
      const task = await createTask({
        title: 'Sub-subtask',
        source: 'obsidian',
        sourceId: `${filePath}:5`,
        obsidianFile: filePath,
        obsidianLine: 5,
        obsidianChecksum: 'mno345',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert: Indentation should be preserved
      expect(result).toBe(true)
      const updatedContent = await readTestMarkdownFile('tasks/project.md')
      expect(updatedContent).toContain('    - [x] Sub-subtask')
      // Other tasks should remain unchanged
      expect(updatedContent).toContain('- [ ] Main task')
      expect(updatedContent).toContain('  - [ ] Subtask 1')
      expect(updatedContent).toContain('  - [ ] Subtask 2')
    })

    test('should NOT update if task is already in target state', async () => {
      // Arrange: Task already marked as done in file
      const content = `# Tasks

- [x] Already done
`
      const filePath = await createTestMarkdownFile('tasks/done.md', content)

      const task = await createTask({
        title: 'Already done',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'pqr678',
        status: 'done',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert: Should return false (no change needed)
      expect(result).toBe(false)
    })
  })

  describe('Loop Prevention', () => {
    test('should add file to pendingWrites when writing back', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Test task
`
      const filePath = await createTestMarkdownFile('tasks/loop.md', content)

      const task = await createTask({
        title: 'Test task',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'stu901',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      await engine.writeBackCompletion(task.id, 'done')

      // Assert: File should be in pendingWrites
      const pendingWrites = engine.getPendingWrites()
      expect(pendingWrites).toContain(filePath)
    })

    test('should skip file in incrementalSync if in pendingWrites', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Test task
`
      const filePath = await createTestMarkdownFile('tasks/skip.md', content)

      const task = await createTask({
        title: 'Test task',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'vwx234',
        status: 'inbox',
      })

      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)

      // Perform write-back (adds to pendingWrites)
      await engine.writeBackCompletion(task.id, 'done')
      expect(engine.getPendingWrites()).toContain(filePath)

      // Act: Run incremental sync on the same file
      const result = await engine.incrementalSync([filePath])

      // Assert: File should be skipped, pendingWrites should be cleared
      expect(result.filesProcessed).toBe(0) // Skipped
      expect(engine.getPendingWrites()).not.toContain(filePath) // Cleared after skip
    })

    test('should clear pendingWrites after file is processed in incrementalSync', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Another task
`
      const filePath = await createTestMarkdownFile('tasks/clear.md', content)

      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)

      // Manually add to pending writes (simulating a write-back)
      // We need to use the public clearPendingWrite to set up the test
      // Actually, let's test the flow through writeBackCompletion

      const task = await createTask({
        title: 'Another task',
        source: 'obsidian',
        sourceId: `${filePath}:3`,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'yza567',
        status: 'inbox',
      })

      // Write back completion
      await engine.writeBackCompletion(task.id, 'done')
      expect(engine.getPendingWrites()).toContain(filePath)

      // First incremental sync should skip and clear
      await engine.incrementalSync([filePath])
      expect(engine.getPendingWrites()).not.toContain(filePath)

      // Second incremental sync should process normally
      const result = await engine.incrementalSync([filePath])
      expect(result.filesProcessed).toBe(1)
    })

    test('should handle error during write-back and clear pendingWrites', async () => {
      // Arrange: Create a task pointing to non-existent file
      const nonExistentPath = join(TEST_VAULT_PATH, 'does-not-exist.md')

      const task = await createTask({
        title: 'Ghost task',
        source: 'obsidian',
        sourceId: `${nonExistentPath}:3`,
        obsidianFile: nonExistentPath,
        obsidianLine: 3,
        obsidianChecksum: 'ghost',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.writeBackCompletion(task.id, 'done')

      // Assert: Should return false and not leave file in pendingWrites
      expect(result).toBe(false)
      expect(engine.getPendingWrites()).not.toContain(nonExistentPath)
    })
  })
})

describe('ObsidianTasksSyncEngine - Bidirectional Sync Conflict Resolution', () => {
  describe('DB wins (catch-up write-back)', () => {
    test('should write back to Obsidian when DB is done but Obsidian shows pending', async () => {
      // Scenario: User completed task in Hub, but write-back failed (server was down)
      // During next sync, we should write the completion back to Obsidian

      // Arrange: Create a markdown file with an incomplete task
      const content = `# Tasks

- [ ] Missed write-back task
`
      const filePath = await createTestMarkdownFile('tasks/catchup.md', content)
      const sourceId = `${filePath}:3`

      // Create a task that was already marked done in DB (simulating missed write-back)
      // Set updatedAt to be AFTER obsidianSyncedAt to indicate DB was updated after last sync
      const now = new Date()
      const lastSyncTime = new Date(now.getTime() - 60000) // 1 minute ago

      const task = await createTask({
        title: 'Missed write-back task',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'old-checksum',
        obsidianSyncedAt: lastSyncTime,
        status: 'done', // Already done in DB
      })

      // Simulate that the task was updated after the last sync
      await updateTask(task.id, {
        status: 'done',
        // This will set updatedAt to now, which is after obsidianSyncedAt
      })

      // Act: Run full sync - should detect conflict and write back
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.fullSync()

      // Assert: File should be updated to show completed
      const updatedContent = await readTestMarkdownFile('tasks/catchup.md')
      expect(updatedContent).toContain('- [x] Missed write-back task')
      expect(result.errors.length).toBe(0)
    })

    test('should write back cancelled status when DB is cancelled but Obsidian shows pending', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Cancelled task
`
      const filePath = await createTestMarkdownFile('tasks/cancelled-catchup.md', content)
      const sourceId = `${filePath}:3`

      const lastSyncTime = new Date(Date.now() - 60000)

      const task = await createTask({
        title: 'Cancelled task',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'old-checksum',
        obsidianSyncedAt: lastSyncTime,
        status: 'cancelled',
      })

      await updateTask(task.id, { status: 'cancelled' })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      await engine.fullSync()

      // Assert
      const updatedContent = await readTestMarkdownFile('tasks/cancelled-catchup.md')
      expect(updatedContent).toContain('- [-] Cancelled task')
    })
  })

  describe('Obsidian wins (user unchecked in Obsidian)', () => {
    test('should update DB to inbox when Obsidian shows pending but DB shows done', async () => {
      // Scenario: User completed task in Hub, then unchecked it in Obsidian
      // During next sync, Obsidian should win because it was modified more recently

      // Arrange: Create a markdown file with an incomplete task (user unchecked it)
      const content = `# Tasks

- [ ] Re-opened task
`
      const filePath = await createTestMarkdownFile('tasks/reopened.md', content)
      const sourceId = `${filePath}:3`

      // Create a task that is done in DB but obsidianSyncedAt is AFTER updatedAt
      // This indicates the Obsidian file was modified after our last DB update
      const dbUpdateTime = new Date(Date.now() - 120000) // 2 minutes ago
      const lastSyncTime = new Date(Date.now() - 60000) // 1 minute ago (after DB update)

      const task = await createTask({
        title: 'Re-opened task',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'will-change',
        obsidianSyncedAt: lastSyncTime,
        status: 'done',
      })

      // Manually set updatedAt to before obsidianSyncedAt to simulate the scenario
      // where the DB was updated, then synced, then user unchecked in Obsidian
      const { tasks } = require('../../db/drizzle-schema')
      const { eq } = require('drizzle-orm')
      db.update(tasks)
        .set({ updated_at: dbUpdateTime.toISOString() })
        .where(eq(tasks.id, task.id))
        .run()

      // Act: Run full sync - should detect that Obsidian was modified and update DB
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      await engine.fullSync()

      // Assert: DB should be updated to inbox (pending in Obsidian = inbox in DB)
      const updatedTask = getTask(task.id)
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('inbox')
    })

    test('should update DB to done when Obsidian shows completed but DB shows inbox', async () => {
      // Scenario: User checked task in Obsidian directly

      // Arrange: Obsidian file has completed task
      const content = `# Tasks

- [x] Completed in Obsidian
`
      const filePath = await createTestMarkdownFile('tasks/obs-completed.md', content)
      const sourceId = `${filePath}:3`

      // Set up timestamps so that obsidianSyncedAt is AFTER updatedAt
      // This means the last sync happened after the last DB update, so any
      // changes in Obsidian are newer than DB changes
      const dbUpdateTime = new Date(Date.now() - 120000) // 2 minutes ago
      const lastSyncTime = new Date(Date.now() - 60000) // 1 minute ago (after DB update)

      const task = await createTask({
        title: 'Completed in Obsidian',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'old-checksum', // Different checksum triggers update
        obsidianSyncedAt: lastSyncTime,
        status: 'inbox', // Still inbox in DB
      })

      // Manually set updatedAt to before obsidianSyncedAt
      const { tasks } = require('../../db/drizzle-schema')
      const { eq } = require('drizzle-orm')
      db.update(tasks)
        .set({ updated_at: dbUpdateTime.toISOString() })
        .where(eq(tasks.id, task.id))
        .run()

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      await engine.fullSync()

      // Assert: DB should be updated to done
      const updatedTask = getTask(task.id)
      expect(updatedTask).not.toBeNull()
      expect(updatedTask!.status).toBe('done')
    })
  })

  describe('No conflict (already in sync)', () => {
    test('should not modify file when DB and Obsidian both show done', async () => {
      // Arrange
      const content = `# Tasks

- [x] Already synced done
`
      const filePath = await createTestMarkdownFile('tasks/synced-done.md', content)
      const sourceId = `${filePath}:3`

      await createTask({
        title: 'Already synced done',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'current-checksum',
        status: 'done',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.fullSync()

      // Assert: No changes needed
      const updatedContent = await readTestMarkdownFile('tasks/synced-done.md')
      expect(updatedContent).toContain('- [x] Already synced done')
      // File should not be in pendingWrites (no write-back occurred)
      expect(engine.getPendingWrites()).not.toContain(filePath)
    })

    test('should not modify DB when both show pending/inbox', async () => {
      // Arrange
      const content = `# Tasks

- [ ] Already synced pending
`
      const filePath = await createTestMarkdownFile('tasks/synced-pending.md', content)
      const sourceId = `${filePath}:3`

      const task = await createTask({
        title: 'Already synced pending',
        source: 'obsidian',
        sourceId,
        obsidianFile: filePath,
        obsidianLine: 3,
        obsidianChecksum: 'current-checksum',
        status: 'inbox',
      })

      // Act
      const config = createTestConfig()
      const engine = new ObsidianTasksSyncEngine(config, db)
      const result = await engine.fullSync()

      // Assert
      const updatedTask = getTask(task.id)
      expect(updatedTask!.status).toBe('inbox')
    })
  })
})

describe('ObsidianTasksSyncEngine - Integration with updateTask', () => {
  test('should trigger write-back when task status changes to done via triggerWriteBackOnStatusChange', async () => {
    // Arrange
    const content = `# Integration Test

- [ ] Integration task
`
    const filePath = await createTestMarkdownFile('tasks/integration.md', content)

    const task = await createTask({
      title: 'Integration task',
      source: 'obsidian',
      sourceId: `${filePath}:3`,
      obsidianFile: filePath,
      obsidianLine: 3,
      obsidianChecksum: 'int123',
      status: 'inbox',
    })

    const config = createTestConfig()
    const engine = new ObsidianTasksSyncEngine(config, db)

    // Act: Simulate what would happen when updateTask is called with status: 'done'
    // This tests the triggerWriteBackOnStatusChange method that we'll implement
    const shouldWriteBack = await engine.triggerWriteBackOnStatusChange(
      task.id,
      'inbox', // old status
      'done' // new status
    )

    // Assert
    expect(shouldWriteBack).toBe(true)
    const updatedContent = await readTestMarkdownFile('tasks/integration.md')
    expect(updatedContent).toContain('- [x] Integration task')
  })

  test('should NOT trigger write-back when status changes from inbox to in_progress', async () => {
    // Arrange
    const content = `# Test

- [ ] Status change task
`
    const filePath = await createTestMarkdownFile('tasks/status.md', content)

    const task = await createTask({
      title: 'Status change task',
      source: 'obsidian',
      sourceId: `${filePath}:3`,
      obsidianFile: filePath,
      obsidianLine: 3,
      obsidianChecksum: 'stat456',
      status: 'inbox',
    })

    const config = createTestConfig()
    const engine = new ObsidianTasksSyncEngine(config, db)

    // Act
    const shouldWriteBack = await engine.triggerWriteBackOnStatusChange(
      task.id,
      'inbox',
      'in_progress'
    )

    // Assert
    expect(shouldWriteBack).toBe(false)
    const updatedContent = await readTestMarkdownFile('tasks/status.md')
    expect(updatedContent).toContain('- [ ] Status change task')
  })
})
