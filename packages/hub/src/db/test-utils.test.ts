/**
 * Test utilities test
 *
 * Verifies PGlite-based test database works correctly.
 */

import { describe, test, expect, beforeAll, afterAll } from 'bun:test'
import { createTestDatabase, cleanTestDatabase, type TestDatabase } from './test-utils'
import { threads, messages, tasks } from './drizzle-schema'
import { eq } from 'drizzle-orm'

let db: TestDatabase

beforeAll(async () => {
  db = await createTestDatabase()
})

afterAll(async () => {
  // PGlite cleans up automatically when process exits
})

describe('PGlite Test Database', () => {
  test('should create tables', async () => {
    // Try inserting a thread
    await db.insert(threads).values({
      id: 'test-thread-1',
      title: 'Test Thread',
      status: 'active',
      source_type: 'test',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    // Query it back
    const result = await db.select().from(threads).where(eq(threads.id, 'test-thread-1'))
    expect(result).toHaveLength(1)
    expect(result[0]?.title).toBe('Test Thread')
  })

  test('should handle foreign keys', async () => {
    // Insert a message referencing the thread
    await db.insert(messages).values({
      id: 'test-message-1',
      thread_id: 'test-thread-1',
      role: 'user',
      content: 'Hello!',
      created_at: new Date().toISOString(),
    })

    const result = await db.select().from(messages).where(eq(messages.id, 'test-message-1'))
    expect(result).toHaveLength(1)
    expect(result[0]?.content).toBe('Hello!')
  })

  test('should handle JSONB columns', async () => {
    // Insert a task with tags (JSONB)
    await db.insert(tasks).values({
      id: 'test-task-1',
      source: 'test',
      title: 'Test Task',
      status: 'inbox',
      tags: ['tag1', 'tag2'],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })

    const result = await db.select().from(tasks).where(eq(tasks.id, 'test-task-1'))
    expect(result).toHaveLength(1)
    expect(result[0]?.tags).toEqual(['tag1', 'tag2'])
  })

  test('should clean database', async () => {
    await cleanTestDatabase(db)

    const threadsResult = await db.select().from(threads)
    const messagesResult = await db.select().from(messages)
    const tasksResult = await db.select().from(tasks)

    expect(threadsResult).toHaveLength(0)
    expect(messagesResult).toHaveLength(0)
    expect(tasksResult).toHaveLength(0)
  })
})
