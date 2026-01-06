/**
 * Snapshot Generation Service
 *
 * Generates and publishes snapshots of database state for epoch-based compaction.
 * Snapshots are batches of State Protocol events representing the complete
 * current state of all collections.
 *
 * IMPORTANT: Events must use the standard @durable-streams/state format:
 * { type, key, value, headers: { operation: 'upsert' } }
 *
 * We use 'upsert' for snapshots because:
 * - Client may or may not already have the item (depending on their offset)
 * - Upsert semantics: insert if missing, update if exists
 *
 * Reference: docs/epoch-compaction-design.md - Snapshot Generation section
 */

import { eq } from 'drizzle-orm'
import { stateSchema } from '@remy/core/state'
import type { HubDatabase } from '../db/drizzle-client'
import * as schema from '../db/drizzle-schema'

// ============================================================================
// Types
// ============================================================================

/**
 * Snapshot event structure
 * Uses standard @durable-streams/state format with headers.operation
 */
export interface SnapshotEvent {
  type: string // e.g., "thread", "message", "task"
  key: string // Primary key value
  value: Record<string, unknown> // Full entity state
  headers: {
    operation: 'upsert' // Upsert for snapshots (insert if missing, update if exists)
    snapshot?: boolean // Optional flag to identify snapshot events
  }
}

/**
 * Snapshot metadata returned after generation and publication
 */
export interface SnapshotMetadata {
  streamName: string
  epoch: number
  timestamp: string
  eventCount: number
  firstOutboxId: number // ID of first snapshot event in outbox
  lastOutboxId: number // ID of last snapshot event in outbox
  snapshotOffset: string // Offset after all snapshot events published
}

// ============================================================================
// Snapshot Generation
// ============================================================================

/**
 * Generate a snapshot of current database state
 *
 * Returns an array of State Protocol events representing the complete
 * state of all collections at this point in time.
 *
 * Events use the standard @durable-streams/state format with headers.operation='upsert'
 * so they can be properly processed by StreamDB clients.
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name (for logging)
 * @returns Array of snapshot events
 */
export async function generateSnapshot(
  db: HubDatabase,
  streamName: string
): Promise<SnapshotEvent[]> {
  const events: SnapshotEvent[] = []

  // For each collection in stateSchema, read all rows from DB
  // Note: createStateSchema returns the collections object directly (not wrapped in .collections)
  for (const [collectionName, config] of Object.entries(stateSchema)) {
    const tableName = collectionName // 'threads', 'messages', etc.
    const table = schema[tableName as keyof typeof schema]

    if (!table) {
      console.warn(`[snapshot] Table ${tableName} not found in schema, skipping`)
      continue
    }

    // Type assertion for config - it has type and primaryKey from createStateSchema
    const collectionConfig = config as { type: string; primaryKey: string }

    // Read all rows from this table
    const rows = db.select().from(table).all()

    // Convert each row to a snapshot event using standard format
    for (const row of rows) {
      const rowRecord = row as Record<string, unknown>
      events.push({
        type: collectionConfig.type, // e.g., "thread"
        key: rowRecord[collectionConfig.primaryKey] as string, // e.g., row.id
        value: rowRecord, // Full row data
        headers: {
          operation: 'upsert', // Use upsert for snapshot replay
          snapshot: true, // Flag to identify this came from a snapshot
        },
      })
    }
  }

  console.log(`[snapshot] Generated ${events.length} snapshot events for stream ${streamName}`)
  return events
}

// ============================================================================
// Snapshot Publication
// ============================================================================

/**
 * Publish snapshot to outbox and get metadata
 *
 * Writes all snapshot events to the outbox table in a transaction,
 * then waits for them to be published and returns the final offset.
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name
 * @param epoch - Epoch number for this snapshot
 * @returns Snapshot metadata including offsets
 */
export async function publishSnapshot(
  db: HubDatabase,
  streamName: string,
  epoch: number
): Promise<SnapshotMetadata> {
  const startTime = Date.now()

  // Generate snapshot events
  const events = await generateSnapshot(db, streamName)

  if (events.length === 0) {
    throw new Error(`No events generated for snapshot of stream ${streamName}`)
  }

  const timestamp = new Date().toISOString()
  const txid = `snapshot_${epoch}_${Date.now()}`

  // Write all snapshot events to outbox in a transaction
  const result = db.transaction(() => {
    const outboxIds: number[] = []

    for (const event of events) {
      const inserted = db
        .insert(schema.outbox)
        .values({
          stream_name: streamName,
          event_json: JSON.stringify(event),
          epoch,
          schema_version: 1,
          txid,
          created_at: timestamp,
        })
        .run()

      outboxIds.push(Number(inserted.lastInsertRowid))
    }

    return {
      firstOutboxId: Math.min(...outboxIds),
      lastOutboxId: Math.max(...outboxIds),
    }
  })

  console.log(
    `[snapshot] Published ${events.length} events to outbox ` +
      `(ids ${result.firstOutboxId}-${result.lastOutboxId}) ` +
      `in ${Date.now() - startTime}ms`
  )

  // Wait for publisher to publish all snapshot events
  const snapshotOffset = await waitForPublication(db, result.lastOutboxId)

  return {
    streamName,
    epoch,
    timestamp,
    eventCount: events.length,
    firstOutboxId: result.firstOutboxId,
    lastOutboxId: result.lastOutboxId,
    snapshotOffset,
  }
}

/**
 * Wait for outbox row to be published and return its offset
 *
 * Polls the outbox table until the specified row has a published_at timestamp.
 * The offset is the outbox row ID (publisher uses ID as offset).
 *
 * @param db - Drizzle database instance
 * @param outboxId - Outbox row ID to wait for
 * @param timeoutMs - Timeout in milliseconds (default: 30000)
 * @returns Offset string (the outbox ID)
 * @throws Error if timeout is reached
 */
export async function waitForPublication(
  db: HubDatabase,
  outboxId: number,
  timeoutMs = 30000
): Promise<string> {
  const startTime = Date.now()

  while (Date.now() - startTime < timeoutMs) {
    const row = db.select().from(schema.outbox).where(eq(schema.outbox.id, outboxId)).get()

    if (row?.published_at) {
      // Offset is the outbox row ID (publisher uses ID as offset)
      return String(row.id)
    }

    // Wait 100ms before checking again
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  throw new Error(`Timeout waiting for outbox row ${outboxId} to be published`)
}
