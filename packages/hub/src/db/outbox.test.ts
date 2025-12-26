/**
 * Outbox Table Tests
 *
 * Tests for the transactional outbox pattern implementation.
 * Phase 2 of migration plan: Hub Database Migration to Drizzle
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { unlink } from 'node:fs/promises'
import { eq, isNull } from 'drizzle-orm'
import type { HubDatabase } from './drizzle-client'
import { createDrizzleDatabase, outbox, threads } from './drizzle-client'
import { runMigrations } from './drizzle-migrate'

const TEST_DB_PATH = '.data/test-outbox.db'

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

describe('Outbox Table', () => {
  test('should create outbox table with correct schema', () => {
    // Query should work without errors
    const rows = db.select().from(outbox).all()
    expect(rows).toEqual([])
  })

  test('should insert outbox event with auto-increment ID', () => {
    const event = {
      stream_name: 'state:default',
      event_json: JSON.stringify({ type: 'test', data: 'hello' }),
      txid: 'tx-123',
    }

    const result = db.insert(outbox).values(event).returning().get()

    expect(result).toMatchObject({
      id: 1,
      stream_name: 'state:default',
      event_json: event.event_json,
      txid: 'tx-123',
      published_at: null,
    })
    expect(result.created_at).toBeTruthy()
  })

  test('should insert multiple events with sequential IDs', () => {
    const events = [
      {
        stream_name: 'state:default',
        event_json: JSON.stringify({ type: 'event1' }),
      },
      {
        stream_name: 'state:default',
        event_json: JSON.stringify({ type: 'event2' }),
      },
      {
        stream_name: 'state:default',
        event_json: JSON.stringify({ type: 'event3' }),
      },
    ]

    for (const event of events) {
      db.insert(outbox).values(event).run()
    }

    const allEvents = db.select().from(outbox).all()
    expect(allEvents.length).toBeGreaterThanOrEqual(4) // At least 4 (1 from previous test + 3 new)
  })

  test('should query unpublished events efficiently', () => {
    // Insert some events
    db.insert(outbox)
      .values({
        stream_name: 'state:workspace1',
        event_json: JSON.stringify({ type: 'unpublished1' }),
      })
      .run()

    db.insert(outbox)
      .values({
        stream_name: 'state:workspace1',
        event_json: JSON.stringify({ type: 'unpublished2' }),
      })
      .run()

    // Mark one as published
    const published = db
      .insert(outbox)
      .values({
        stream_name: 'state:workspace1',
        event_json: JSON.stringify({ type: 'published' }),
      })
      .returning()
      .get()

    db.update(outbox)
      .set({ published_at: new Date().toISOString() })
      .where(eq(outbox.id, published.id))
      .run()

    // Query unpublished events
    const unpublished = db.select().from(outbox).where(isNull(outbox.published_at)).all()

    expect(unpublished.length).toBeGreaterThanOrEqual(2)
    expect(unpublished.every((e) => e.published_at === null)).toBe(true)
  })

  test('should support transactional outbox pattern', () => {
    const threadId = 'thread-test-123'
    const now = new Date().toISOString()

    // Transaction: insert thread + outbox event
    db.transaction((tx) => {
      // Insert business data
      tx.insert(threads)
        .values({
          id: threadId,
          title: 'Test Thread',
          status: 'active',
          source_type: 'test',
          created_at: now,
          updated_at: now,
        })
        .run()

      // Insert outbox event
      tx.insert(outbox)
        .values({
          stream_name: 'state:default',
          event_json: JSON.stringify({
            type: 'thread.created',
            id: threadId,
            title: 'Test Thread',
          }),
          txid: `tx-${threadId}`,
        })
        .run()
    })

    // Verify both were created
    const thread = db.select().from(threads).where(eq(threads.id, threadId)).get()
    expect(thread).toBeTruthy()
    expect(thread?.title).toBe('Test Thread')

    const event = db
      .select()
      .from(outbox)
      .where(eq(outbox.txid, `tx-${threadId}`))
      .get()
    expect(event).toBeTruthy()
    expect(event?.published_at).toBeNull()
  })

  test('should rollback both business data and outbox on transaction failure', () => {
    const threadId = 'thread-fail-123'
    const now = new Date().toISOString()

    let error: Error | null = null
    try {
      db.transaction((tx) => {
        // Insert business data
        tx.insert(threads)
          .values({
            id: threadId,
            title: 'Will Fail',
            status: 'active',
            source_type: 'test',
            created_at: now,
            updated_at: now,
          })
          .run()

        // Insert outbox event
        tx.insert(outbox)
          .values({
            stream_name: 'state:default',
            event_json: JSON.stringify({ type: 'thread.created', id: threadId }),
          })
          .run()

        // Force an error
        throw new Error('Simulated failure')
      })
    } catch (e) {
      error = e as Error
    }

    expect(error?.message).toBe('Simulated failure')

    // Verify nothing was committed
    const thread = db.select().from(threads).where(eq(threads.id, threadId)).get()
    expect(thread).toBeUndefined()

    const events = db
      .select()
      .from(outbox)
      .where(eq(outbox.event_json, JSON.stringify({ type: 'thread.created', id: threadId })))
      .all()
    expect(events.length).toBe(0)
  })

  test('should update published_at timestamp', () => {
    const event = db
      .insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify({ type: 'to-publish' }),
      })
      .returning()
      .get()

    expect(event.published_at).toBeNull()

    const now = new Date().toISOString()
    db.update(outbox).set({ published_at: now }).where(eq(outbox.id, event.id)).run()

    const updated = db.select().from(outbox).where(eq(outbox.id, event.id)).get()
    expect(updated?.published_at).toBe(now)
  })

  test('should handle different stream names', () => {
    const streams = ['state:workspace1', 'state:workspace2', 'state:workspace3']

    for (const stream of streams) {
      db.insert(outbox)
        .values({
          stream_name: stream,
          event_json: JSON.stringify({ type: 'test', stream }),
        })
        .run()
    }

    for (const stream of streams) {
      const events = db.select().from(outbox).where(eq(outbox.stream_name, stream)).all()
      expect(events.length).toBeGreaterThanOrEqual(1)
    }
  })
})
