/**
 * Outbox Publisher Tests
 *
 * Tests for the OutboxPublisher service that reads from the outbox table
 * and publishes to Durable Streams.
 *
 * Phase 4 of migration plan: Hub Outbox Publisher
 */

import { DurableStream } from '@durable-streams/client'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { eq, isNull } from 'drizzle-orm'
import { mkdtempSync, rmSync } from 'node:fs'
import { unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { HubDatabase } from '../db/drizzle-client'
import { createDrizzleDatabase, outbox } from '../db/drizzle-client'
import { runMigrations } from '../db/drizzle-migrate'
import { OutboxPublisher } from './publisher'
import type { StreamServer } from './server'
import { startStreamServer } from './server'

const TEST_DB_PATH = '.data/test-publisher.db'

let db: HubDatabase
let server: StreamServer
let testDir: string
let streamUrl: string

beforeAll(async () => {
  // Create .data directory if it doesn't exist
  const { mkdirSync } = await import('node:fs')
  try {
    mkdirSync('.data', { recursive: true })
  } catch {
    // Directory exists
  }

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

  // Start Durable Streams server
  testDir = mkdtempSync(join(tmpdir(), 'publisher-test-'))
  server = await startStreamServer({
    port: 0, // Random port
    dataDir: testDir,
  })

  streamUrl = `${server.baseUrl}/v1/stream/state:test`
})

afterAll(async () => {
  // Stop server
  await server.stop()

  // Clean up test directory
  rmSync(testDir, { recursive: true, force: true })

  // Clean up test database
  try {
    await unlink(TEST_DB_PATH)
    await unlink(`${TEST_DB_PATH}-shm`)
    await unlink(`${TEST_DB_PATH}-wal`)
  } catch {
    // Best effort cleanup
  }
})

describe('OutboxPublisher', () => {
  test('should create publisher instance', () => {
    const publisher = new OutboxPublisher(db, streamUrl)
    expect(publisher).toBeDefined()
  })

  test('should start and stop publisher', async () => {
    const publisher = new OutboxPublisher(db, streamUrl, { pollIntervalMs: 1000 })

    await publisher.start()
    publisher.stop()

    // Should be able to restart
    await publisher.start()
    publisher.stop()
  })

  test('should publish unpublished events from outbox', async () => {
    // Insert test events into outbox
    const event1 = {
      stream_name: 'state:test',
      event_json: JSON.stringify({
        type: 'insert',
        collection: 'threads',
        value: { id: 'thread-1', title: 'Test 1' },
      }),
    }

    const event2 = {
      stream_name: 'state:test',
      event_json: JSON.stringify({
        type: 'insert',
        collection: 'threads',
        value: { id: 'thread-2', title: 'Test 2' },
      }),
    }

    db.insert(outbox).values(event1).run()
    db.insert(outbox).values(event2).run()

    // Create publisher
    const publisher = new OutboxPublisher(db, streamUrl, { pollIntervalMs: 50 })
    await publisher.start()

    // Manually publish batch
    const count = await publisher.publishBatch()
    expect(count).toBeGreaterThanOrEqual(2)

    publisher.stop()

    // Verify events were marked as published
    const unpublished = db.select().from(outbox).where(isNull(outbox.published_at)).all()

    // The unpublished count should have decreased
    expect(unpublished.every((e) => !e.event_json.includes('thread-1'))).toBe(true)
    expect(unpublished.every((e) => !e.event_json.includes('thread-2'))).toBe(true)
  })

  test('should set published_at timestamp after publication', async () => {
    // Insert test event
    const result = db
      .insert(outbox)
      .values({
        stream_name: 'state:test',
        event_json: JSON.stringify({
          type: 'insert',
          collection: 'messages',
          value: { id: 'msg-1', content: 'Hello' },
        }),
      })
      .returning()
      .get()

    expect(result.published_at).toBeNull()

    // Publish
    const publisher = new OutboxPublisher(db, streamUrl)
    await publisher.start()
    const count = await publisher.publishBatch()
    publisher.stop()

    expect(count).toBeGreaterThanOrEqual(1)

    // Verify published_at was set
    const updated = db.select().from(outbox).where(eq(outbox.id, result.id)).get()
    expect(updated?.published_at).toBeTruthy()
    expect(typeof updated?.published_at).toBe('string')
  })

  test('should read published events from stream', async () => {
    // Insert events
    const events = [
      {
        stream_name: 'state:test',
        event_json: JSON.stringify({
          type: 'insert',
          collection: 'threads',
          value: { id: 'th-101', title: 'Stream Test 1' },
        }),
      },
      {
        stream_name: 'state:test',
        event_json: JSON.stringify({
          type: 'insert',
          collection: 'threads',
          value: { id: 'th-102', title: 'Stream Test 2' },
        }),
      },
    ]

    for (const event of events) {
      db.insert(outbox).values(event).run()
    }

    // Publish
    const publisher = new OutboxPublisher(db, streamUrl)
    await publisher.start()
    await publisher.publishBatch()
    publisher.stop()

    // Read from stream
    const handle = await DurableStream.create({
      url: streamUrl,
      contentType: 'application/json',
    })

    const response = await handle.stream({ live: false })
    const data = await response.json()

    // Verify events are in stream
    const streamEvents = data as Array<{ value?: { id?: string } }>
    expect(Array.isArray(streamEvents)).toBe(true)
    expect(streamEvents.length).toBeGreaterThanOrEqual(2)

    // Find our test events
    const testEvents = streamEvents.filter(
      (e) => e.value?.id === 'th-101' || e.value?.id === 'th-102'
    )
    expect(testEvents.length).toBe(2)
  })

  test('should handle polling loop automatically', async () => {
    // Insert events
    db.insert(outbox)
      .values({
        stream_name: 'state:test',
        event_json: JSON.stringify({
          type: 'insert',
          collection: 'workers',
          value: { id: 'worker-1', status: 'online' },
        }),
      })
      .run()

    // Start publisher with fast polling
    const publisher = new OutboxPublisher(db, streamUrl, { pollIntervalMs: 50 })
    await publisher.start()

    // Wait for a few poll cycles
    await new Promise((resolve) => setTimeout(resolve, 200))

    // Stop publisher
    publisher.stop()

    // Verify events were published
    const unpublished = db
      .select()
      .from(outbox)
      .where(isNull(outbox.published_at))
      .all()
      .filter((e) => e.event_json.includes('worker-1'))

    expect(unpublished.length).toBe(0)
  })

  test('should batch publish multiple events efficiently', async () => {
    // Insert many events
    const eventCount = 10
    for (let i = 0; i < eventCount; i++) {
      db.insert(outbox)
        .values({
          stream_name: 'state:test',
          event_json: JSON.stringify({
            type: 'insert',
            collection: 'messages',
            value: { id: `msg-batch-${i}`, content: `Message ${i}` },
          }),
        })
        .run()
    }

    // Publish with small batch size
    const publisher = new OutboxPublisher(db, streamUrl, { batchSize: 5 })
    await publisher.start()

    // First batch
    const count1 = await publisher.publishBatch()
    expect(count1).toBeLessThanOrEqual(5)

    // Second batch
    const count2 = await publisher.publishBatch()
    expect(count2).toBeLessThanOrEqual(5)

    publisher.stop()

    // All should be published
    expect(count1 + count2).toBeGreaterThanOrEqual(eventCount)
  })

  test('should handle empty outbox gracefully', async () => {
    // Create fresh publisher
    const publisher = new OutboxPublisher(db, `${server.baseUrl}/v1/stream/state:empty`)
    await publisher.start()

    // Publish from empty outbox
    const count = await publisher.publishBatch()
    expect(count).toBe(0)

    publisher.stop()
  })

  test('should preserve event order', async () => {
    const streamUrl = `${server.baseUrl}/v1/stream/state:order-test`

    // Insert events in specific order
    const events = []
    for (let i = 1; i <= 5; i++) {
      events.push({
        stream_name: 'state:order-test',
        event_json: JSON.stringify({
          type: 'insert',
          collection: 'test',
          value: { seq: i },
        }),
      })
    }

    for (const event of events) {
      db.insert(outbox).values(event).run()
    }

    // Publish
    const publisher = new OutboxPublisher(db, streamUrl)
    await publisher.start()
    await publisher.publishBatch()
    publisher.stop()

    // Read from stream
    const handle = await DurableStream.create({
      url: streamUrl,
      contentType: 'application/json',
    })

    const response = await handle.stream({ live: false })
    const data = (await response.json()) as Array<{ value?: { seq?: number } }>

    // Verify order is preserved
    const seqs = data.map((e) => e.value?.seq).filter(Boolean)
    expect(seqs).toEqual([1, 2, 3, 4, 5])
  })
})
