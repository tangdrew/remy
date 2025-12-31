/**
 * Task Mention Parsing Tests
 *
 * Tests for parseTaskMentions() and formatTaskContext() functions.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { unlink } from 'node:fs/promises'
import type { HubDatabase } from '../db/drizzle-client'
import { createDrizzleDatabase } from '../db/drizzle-client'
import { runMigrations } from '../db/drizzle-migrate'
import { createTask, setTasksDatabase } from '../db/queries/tasks'
import { formatTaskContext, parseTaskMentions } from './parse-mentions'

const TEST_DB_PATH = '.data/test-parse-mentions.db'

let db: HubDatabase

beforeAll(async () => {
  // Clean up any existing test database
  try {
    await unlink(TEST_DB_PATH)
    await unlink(`${TEST_DB_PATH}-shm`)
    await unlink(`${TEST_DB_PATH}-wal`)
  } catch {
    // Files don't exist, that's fine
  }

  // Run migrations to create schema
  await runMigrations({ dbPath: TEST_DB_PATH, verbose: false })

  // Create database connection
  db = createDrizzleDatabase(TEST_DB_PATH)
  setTasksDatabase(db)
})

afterAll(async () => {
  // Clean up test database
  try {
    await unlink(TEST_DB_PATH)
    await unlink(`${TEST_DB_PATH}-shm`)
    await unlink(`${TEST_DB_PATH}-wal`)
  } catch {
    // Best effort cleanup
  }
})

describe('parseTaskMentions', () => {
  test('should parse single task mention', async () => {
    // Create a test task
    const task = await createTask({
      title: 'Fix login bug',
      description: 'User cannot login with OAuth',
      status: 'todo',
      priority: 3,
    })

    const content = `Please help with @task[${task.id}](Fix login bug)`

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(1)
    expect(result.tasks[0]!.id).toBe(task.id)
    expect(result.tasks[0]!.title).toBe('Fix login bug')
    expect(result.cleanContent).toBe('Please help with [Task: Fix login bug]')
  })

  test('should parse multiple task mentions', async () => {
    // Create test tasks
    const task1 = await createTask({
      title: 'Add dark mode',
      status: 'in_progress',
      priority: 2,
    })

    const task2 = await createTask({
      title: 'Write documentation',
      status: 'todo',
      priority: 1,
    })

    const content = `Work on @task[${task1.id}](Add dark mode) and @task[${task2.id}](Write documentation)`

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(2)
    expect(result.tasks.map((t) => t.id)).toContain(task1.id)
    expect(result.tasks.map((t) => t.id)).toContain(task2.id)
    expect(result.cleanContent).toBe(
      'Work on [Task: Add dark mode] and [Task: Write documentation]'
    )
  })

  test('should handle mentions without title', async () => {
    const task = await createTask({
      title: 'Refactor database',
      status: 'todo',
    })

    const content = `Check @task[${task.id}]`

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(1)
    expect(result.tasks[0]!.id).toBe(task.id)
    expect(result.cleanContent).toBe('Check [Task: Refactor database]')
  })

  test('should handle content with no mentions', () => {
    const content = 'This is a regular message with no task mentions'

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(0)
    expect(result.cleanContent).toBe(content)
  })

  test('should handle invalid task IDs gracefully', () => {
    const content = 'Look at @task[nonexistent-id](Unknown Task)'

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(0)
    expect(result.cleanContent).toBe('Look at [Task: Unknown]')
  })

  test('should deduplicate same task mentioned multiple times', async () => {
    const task = await createTask({
      title: 'Update API',
      status: 'in_progress',
    })

    const content = `First @task[${task.id}](Update API) and later @task[${task.id}](Update API)`

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(1)
    expect(result.tasks[0]!.id).toBe(task.id)
  })

  test('should handle mixed valid and invalid mentions', async () => {
    const task = await createTask({
      title: 'Valid task',
      status: 'todo',
    })

    const content = `Valid @task[${task.id}](Valid task) and invalid @task[bad-id](Invalid)`

    const result = parseTaskMentions(content)

    expect(result.tasks).toHaveLength(1)
    expect(result.tasks[0]!.id).toBe(task.id)
    expect(result.cleanContent).toBe('Valid [Task: Valid task] and invalid [Task: Unknown]')
  })
})

describe('formatTaskContext', () => {
  test('should format single task context', async () => {
    const task = await createTask({
      title: 'Test Task',
      description: 'This is a test',
      status: 'todo',
      priority: 2,
      project: 'remy',
      tags: ['bug', 'urgent'],
      agentActionable: true,
    })

    const formatted = formatTaskContext([task])

    expect(formatted).toContain('<referenced-tasks>')
    expect(formatted).toContain('</referenced-tasks>')
    expect(formatted).toContain('Test Task')
    expect(formatted).toContain(task.id)
    expect(formatted).toContain('Status**: todo')
    expect(formatted).toContain('Priority**: 2')
    expect(formatted).toContain('Project**: remy')
    expect(formatted).toContain('Tags**: bug, urgent')
    expect(formatted).toContain('Description**: This is a test')
    expect(formatted).toContain('Agent Actionable**: Yes')
  })

  test('should format multiple tasks', async () => {
    const task1 = await createTask({
      title: 'First Task',
      status: 'in_progress',
    })

    const task2 = await createTask({
      title: 'Second Task',
      status: 'done',
    })

    const formatted = formatTaskContext([task1, task2])

    expect(formatted).toContain('First Task')
    expect(formatted).toContain('Second Task')
    expect(formatted).toContain(task1.id)
    expect(formatted).toContain(task2.id)
  })

  test('should return empty string for no tasks', () => {
    const formatted = formatTaskContext([])

    expect(formatted).toBe('')
  })

  test('should handle tasks with null fields', async () => {
    const task = await createTask({
      title: 'Minimal Task',
      status: 'inbox',
      // No description, project, tags, etc.
    })

    const formatted = formatTaskContext([task])

    expect(formatted).toContain('Minimal Task')
    expect(formatted).toContain('Description**: No description')
    expect(formatted).toContain('Project**: None')
    expect(formatted).toContain('Tags**: None')
    expect(formatted).toContain('Due**: Not set')
  })

  test('should format due date correctly', async () => {
    const dueDate = new Date('2025-12-31T23:59:59Z')
    const task = await createTask({
      title: 'Task with due date',
      status: 'todo',
      dueAt: dueDate,
    })

    const formatted = formatTaskContext([task])

    expect(formatted).toContain('Due**: 2025-12-31T23:59:59.000Z')
  })

  test('should include tools instruction', async () => {
    const task = await createTask({
      title: 'Any Task',
      status: 'todo',
    })

    const formatted = formatTaskContext([task])

    expect(formatted).toContain('tasks.update')
    expect(formatted).toContain('tasks.complete')
    expect(formatted).toContain('referenced the following tasks')
  })
})
