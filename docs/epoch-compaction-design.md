# Epoch-Based Snapshot and Compaction System Design

**Date:** 2026-01-06  
**Author:** design-worker  
**Status:** Draft  
**Epic:** remy-qpgahh-mk2wkeq3vg0

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Architecture Overview](#architecture-overview)
3. [Database Schema Extensions](#database-schema-extensions)
4. [Snapshot Generation](#snapshot-generation)
5. [Compaction Workflow](#compaction-workflow)
6. [410 Gone Implementation](#410-gone-implementation)
7. [Epoch Rotation & Triggers](#epoch-rotation--triggers)
8. [Client Recovery Flow](#client-recovery-flow)
9. [Migration Strategy](#migration-strategy)
10. [Implementation Phases](#implementation-phases)
11. [Testing Strategy](#testing-strategy)
12. [Appendix](#appendix)

---

## Executive Summary

### Problem Statement

The current outbox-to-DurableStream architecture appends events indefinitely, leading to unbounded storage growth. While State Protocol provides `reset` control messages for client rebootstrap, we lack server-side compaction capabilities.

### Solution Overview

Design an **epoch-based compaction system** that:

1. **Tracks epochs** - Version streams to distinguish pre/post-compaction states
2. **Generates snapshots** - Create point-in-time state snapshots in State Protocol format
3. **Compacts safely** - Delete old events while preserving client recovery paths
4. **Validates offsets** - Return `410 Gone` for stale offsets with recovery guidance
5. **Automates retention** - Trigger compaction based on size, age, or manual policies

### Key Design Principles

Following system design best practices:

- **Deep modules**: Compaction service encapsulates complexity; callers use simple `compact(stream)` API
- **Define errors away**: 410 response includes recovery offset, eliminating "what now?" questions
- **Information hiding**: Epoch internals hidden from most application code
- **Pull complexity down**: Snapshot format generation handled internally, not exposed to callers

---

## Architecture Overview

### System Components

```
┌─────────────────────────────────────────────────────────────────┐
│                         Application Layer                        │
│  (Business logic writes to DB + outbox in transaction)          │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                        Outbox Table (SQLite)                     │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │ id | stream_name | event_json | epoch | schema_version   │  │
│  │ txid | created_at | published_at | compacted_at          │  │
│  └──────────────────────────────────────────────────────────┘  │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                      OutboxPublisher Service                     │
│  • Polls for unpublished events                                 │
│  • Appends to DurableStream                                     │
│  • Validates offset requests                                    │
│  • Returns 410 Gone for stale offsets                           │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                      CompactionService                           │
│  • Monitors retention policies                                  │
│  • Creates snapshots from current state                         │
│  • Publishes reset control messages                             │
│  • Deletes old events atomically                                │
│  • Increments epoch and updates manifest                        │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                     StreamManifest (metadata)                    │
│  • current_epoch                                                │
│  • earliest_offset                                              │
│  • latest_snapshot_offset                                       │
│  • compaction_policy                                            │
└─────────────────────────────────────────────────────────────────┘
```

### Data Flow: Normal Operation

```
1. App writes → DB + outbox (epoch=1)
2. Publisher reads outbox → appends to stream
3. Client consumes stream → builds StreamDB state
```

### Data Flow: Compaction

```
1. CompactionService triggers (size/age threshold)
2. Generate snapshot from current StreamDB state
3. Append snapshot events to outbox (op="snapshot")
4. Append reset control message (epoch=2, offset=snapshot_offset)
5. Delete old outbox rows (epoch < 2, id < snapshot_id)
6. Update manifest: epoch=2, earliest_offset=snapshot_offset
7. Client sees reset → truncates StreamDB → rebuilds from snapshot
```

---

## Database Schema Extensions

### 1. Extend Outbox Table

Add epoch and schema version tracking to each event:

```typescript
// packages/hub/src/db/drizzle-schema.ts

export const outbox = sqliteTable(
  'outbox',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stream_name: text('stream_name').notNull(),
    event_json: text('event_json').notNull(),
    txid: text('txid'),
    
    // NEW: Epoch tracking
    epoch: integer('epoch').notNull().default(1),
    
    // NEW: Schema version for forward compatibility
    schema_version: integer('schema_version').notNull().default(1),
    
    created_at: text('created_at')
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
    published_at: text('published_at'),
    
    // NEW: Track when this row was involved in compaction
    compacted_at: text('compacted_at'),
  },
  (table) => ({
    // Existing index for unpublished events
    unpublishedIdx: index('idx_outbox_unpublished').on(
      table.stream_name,
      table.id
    ),
    
    // NEW: Index for epoch-based queries
    epochIdx: index('idx_outbox_epoch').on(
      table.stream_name,
      table.epoch,
      table.id
    ),
  })
)
```

**Why `epoch` column?**
- Enables filtering events by generation: `WHERE epoch >= 2`
- Simplifies compaction: delete all rows with `epoch < current_epoch`
- Supports partial compaction (keep last N epochs)

**Why `schema_version` column?**
- Future-proofs against State Protocol schema changes
- Allows gradual migration without breaking old clients
- Documents the format version used when event was created

### 2. Stream Manifest Table

Track metadata for each stream (current epoch, offsets, policies):

```typescript
// packages/hub/src/db/drizzle-schema.ts

export const streamManifest = sqliteTable(
  'stream_manifest',
  {
    stream_name: text('stream_name').primaryKey(),
    
    // Epoch tracking
    current_epoch: integer('current_epoch').notNull().default(1),
    
    // Offset boundaries
    earliest_offset: text('earliest_offset').notNull().default('-1'),
    latest_offset: text('latest_offset'), // Last published offset
    
    // Snapshot tracking
    latest_snapshot_offset: text('latest_snapshot_offset'),
    latest_snapshot_epoch: integer('latest_snapshot_epoch'),
    latest_snapshot_event_count: integer('latest_snapshot_event_count'),
    
    // Retention policy (JSON)
    retention_policy: text('retention_policy'), // { maxAgeMs, maxEvents, minEpochs }
    
    // Compaction history
    last_compacted_at: text('last_compacted_at'),
    compaction_count: integer('compaction_count').notNull().default(0),
    
    // Stats
    total_events_published: integer('total_events_published').notNull().default(0),
    total_events_compacted: integer('total_events_compacted').notNull().default(0),
    
    // Timestamps
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    // Index for finding streams needing compaction
    compactionIdx: index('idx_manifest_compaction').on(
      table.last_compacted_at,
      table.current_epoch
    ),
  })
)

export type StreamManifest = typeof streamManifest.$inferSelect
export type NewStreamManifest = typeof streamManifest.$inferInsert
```

**Design rationale:**
- Single source of truth for stream metadata
- Enables efficient "which streams need compaction?" queries
- Tracks statistics for monitoring and alerting

### 3. Compaction History Table

Audit log of all compaction operations:

```typescript
// packages/hub/src/db/drizzle-schema.ts

export const compactionHistory = sqliteTable(
  'compaction_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stream_name: text('stream_name').notNull(),
    
    // Epoch transition
    from_epoch: integer('from_epoch').notNull(),
    to_epoch: integer('to_epoch').notNull(),
    
    // Offset range compacted
    from_offset: text('from_offset').notNull(),
    to_offset: text('to_offset').notNull(),
    
    // Snapshot info
    snapshot_offset: text('snapshot_offset'),
    snapshot_event_count: integer('snapshot_event_count'),
    
    // Metrics
    events_removed: integer('events_removed').notNull(),
    events_retained: integer('events_retained').notNull(),
    duration_ms: integer('duration_ms'),
    
    // Status
    status: text('status').notNull(), // 'success' | 'failed' | 'rolled_back'
    error_message: text('error_message'),
    
    // Timestamps
    started_at: text('started_at').notNull(),
    completed_at: text('completed_at'),
  },
  (table) => ({
    streamNameIdx: index('idx_compaction_history_stream').on(
      table.stream_name,
      table.started_at
    ),
  })
)

export type CompactionHistory = typeof compactionHistory.$inferSelect
export type NewCompactionHistory = typeof compactionHistory.$inferInsert
```

**Purpose:**
- Debugging: trace why a client saw a reset
- Monitoring: track compaction effectiveness
- Compliance: audit trail for data retention

---

## Snapshot Generation

### Overview

A snapshot is a batch of State Protocol `insert` events (with `op="snapshot"`) that represent the entire current state of all collections. Clients receiving these events can rebuild their StreamDB to the exact state at the snapshot point.

### Snapshot Format

Snapshots use standard State Protocol insert events:

```typescript
// Snapshot event structure
interface SnapshotEvent {
  type: string           // e.g., "thread", "message", "task"
  op: "snapshot"         // Special op indicating this is snapshot data
  key: string            // Primary key value
  value: Record<string, unknown>  // Full entity state
  timestamp: string      // ISO 8601 snapshot timestamp
}
```

**Example snapshot batch:**

```json
[
  {
    "type": "thread",
    "op": "snapshot",
    "key": "th_abc123",
    "value": {
      "id": "th_abc123",
      "title": "User Support Ticket",
      "status": "active",
      "created_at": "2026-01-05T10:00:00Z",
      "updated_at": "2026-01-06T14:30:00Z"
    },
    "timestamp": "2026-01-06T15:00:00Z"
  },
  {
    "type": "message",
    "op": "snapshot",
    "key": "msg_xyz789",
    "value": {
      "id": "msg_xyz789",
      "thread_id": "th_abc123",
      "role": "user",
      "content": "How do I reset my password?",
      "created_at": "2026-01-05T10:01:00Z"
    },
    "timestamp": "2026-01-06T15:00:00Z"
  }
  // ... more entities
]
```

### Snapshot Generation Algorithm

```typescript
// packages/hub/src/streams/snapshots.ts

import { stateSchema } from '@remy/core/state'
import type { HubDatabase } from '../db/drizzle-client'
import * as schema from '../db/drizzle-schema'

/**
 * Generate a snapshot of current database state
 * 
 * Returns an array of State Protocol events (op="snapshot") representing
 * the complete state of all collections at this point in time.
 */
export async function generateSnapshot(
  db: HubDatabase,
  streamName: string
): Promise<SnapshotEvent[]> {
  const timestamp = new Date().toISOString()
  const events: SnapshotEvent[] = []

  // For each collection in stateSchema, read all rows from DB
  for (const [collectionName, config] of Object.entries(stateSchema.collections)) {
    const tableName = collectionName // 'threads', 'messages', etc.
    const table = schema[tableName]
    
    if (!table) {
      console.warn(`[snapshot] Table ${tableName} not found in schema, skipping`)
      continue
    }

    // Read all rows from this table
    const rows = db.select().from(table).all()

    // Convert each row to a snapshot event
    for (const row of rows) {
      events.push({
        type: config.type,           // e.g., "thread"
        op: 'snapshot',
        key: row[config.primaryKey], // e.g., row.id
        value: row,                  // Full row data
        timestamp,
      })
    }
  }

  console.log(`[snapshot] Generated ${events.length} snapshot events for stream ${streamName}`)
  return events
}

/**
 * Snapshot metadata returned after generation
 */
export interface SnapshotMetadata {
  streamName: string
  epoch: number
  timestamp: string
  eventCount: number
  firstOutboxId: number    // ID of first snapshot event in outbox
  lastOutboxId: number     // ID of last snapshot event in outbox
  snapshotOffset: string   // Offset after all snapshot events published
}
```

### Snapshot Publication

```typescript
/**
 * Publish snapshot to outbox and get metadata
 * 
 * Writes all snapshot events to the outbox table in a transaction,
 * then waits for them to be published and returns the final offset.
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
      const inserted = db.insert(schema.outbox).values({
        stream_name: streamName,
        event_json: JSON.stringify(event),
        epoch,
        schema_version: 1,
        txid,
        created_at: timestamp,
      }).run()
      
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
  // (In production, this would poll or use a notification mechanism)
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
 */
async function waitForPublication(
  db: HubDatabase,
  outboxId: number,
  timeoutMs = 30000
): Promise<string> {
  const startTime = Date.now()
  
  while (Date.now() - startTime < timeoutMs) {
    const row = db
      .select()
      .from(schema.outbox)
      .where(eq(schema.outbox.id, outboxId))
      .get()
    
    if (row?.published_at) {
      // Offset is the outbox row ID (publisher uses ID as offset)
      return String(row.id)
    }
    
    // Wait 100ms before checking again
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  
  throw new Error(`Timeout waiting for outbox row ${outboxId} to be published`)
}
```

### Client Snapshot Handling

Clients using `@durable-streams/state` automatically handle snapshot events:

```typescript
// In StreamDB dispatcher (part of @durable-streams/state)
// This is informational - we don't need to implement this

case 'snapshot':
  // Snapshot events are treated like normal inserts
  // StreamDB upserts the value into the collection
  handler.upsert(event.key, event.value)
  break
```

**Key insight:** Snapshot events are just normal State Protocol inserts with `op="snapshot"`. StreamDB treats them identically to regular inserts, so no client changes are needed.

---

## Compaction Workflow

### High-Level Steps

```
┌────────────────────────────────────────────────────────────────┐
│ 1. VALIDATE: Check if compaction is safe and beneficial       │
│    • Stream exists and has events                             │
│    • Enough old data to justify compaction                    │
│    • No active compaction in progress                         │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 2. SNAPSHOT: Generate current state snapshot                  │
│    • Read all tables (threads, messages, etc.)                │
│    • Convert to State Protocol snapshot events                │
│    • Write to outbox with new epoch number                    │
│    • Wait for snapshot events to be published                 │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 3. RESET: Publish control message to signal clients           │
│    • Create reset control event                               │
│    • Include new epoch and snapshot offset                    │
│    • Write to outbox and wait for publication                 │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 4. COMPACT: Delete old events atomically                      │
│    • DELETE FROM outbox WHERE epoch < new_epoch               │
│    • Record metrics (events removed, duration)                │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 5. UPDATE: Increment epoch and update manifest                │
│    • current_epoch = new_epoch                                │
│    • earliest_offset = snapshot_offset                        │
│    • last_compacted_at = now                                  │
│    • Record compaction history                                │
└────────────────────────────────────────────────────────────────┘
```

### Implementation

```typescript
// packages/hub/src/streams/compaction.ts

import { eq, lt, and, isNull } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client'
import * as schema from '../db/drizzle-schema'
import { publishSnapshot, type SnapshotMetadata } from './snapshots'

/**
 * Compaction result with metrics
 */
export interface CompactionResult {
  streamName: string
  fromEpoch: number
  toEpoch: number
  eventsRemoved: number
  eventsRetained: number
  snapshotEventCount: number
  durationMs: number
  newEarliestOffset: string
}

/**
 * Compact a stream: snapshot + reset + delete old events
 * 
 * This is the main entry point for compaction. It orchestrates all steps
 * atomically and returns metrics about what was compacted.
 * 
 * @throws {CompactionError} If compaction fails at any step
 */
export async function compactStream(
  db: HubDatabase,
  streamName: string
): Promise<CompactionResult> {
  const startTime = Date.now()
  
  console.log(`[compaction] Starting compaction for stream: ${streamName}`)

  // STEP 1: Validate and get current manifest
  const manifest = await getOrCreateManifest(db, streamName)
  const fromEpoch = manifest.current_epoch
  const toEpoch = fromEpoch + 1

  // Check if there's enough old data to justify compaction
  const oldEventCount = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.outbox)
    .where(
      and(
        eq(schema.outbox.stream_name, streamName),
        lt(schema.outbox.epoch, toEpoch)
      )
    )
    .get()?.count ?? 0

  if (oldEventCount < 100) {
    throw new CompactionError(
      `Not enough events to compact (${oldEventCount} < 100)`,
      'INSUFFICIENT_DATA'
    )
  }

  // Record compaction start
  const historyId = db
    .insert(schema.compactionHistory)
    .values({
      stream_name: streamName,
      from_epoch: fromEpoch,
      to_epoch: toEpoch,
      from_offset: manifest.earliest_offset,
      to_offset: manifest.latest_offset ?? 'unknown',
      status: 'started',
      started_at: new Date().toISOString(),
    })
    .run()
    .lastInsertRowid

  try {
    // STEP 2: Generate and publish snapshot
    console.log(`[compaction] Generating snapshot (epoch ${fromEpoch} → ${toEpoch})`)
    const snapshot = await publishSnapshot(db, streamName, toEpoch)

    // STEP 3: Publish reset control message
    console.log(`[compaction] Publishing reset control message`)
    await publishResetMessage(db, streamName, toEpoch, snapshot.snapshotOffset)

    // STEP 4: Delete old events (in a transaction for atomicity)
    console.log(`[compaction] Deleting old events (epoch < ${toEpoch})`)
    const deleteResult = db.transaction(() => {
      const result = db
        .delete(schema.outbox)
        .where(
          and(
            eq(schema.outbox.stream_name, streamName),
            lt(schema.outbox.epoch, toEpoch)
          )
        )
        .run()

      return result.changes
    })

    console.log(`[compaction] Deleted ${deleteResult} old events`)

    // STEP 5: Update manifest
    const retainedCount = db
      .select({ count: sql<number>`count(*)` })
      .from(schema.outbox)
      .where(eq(schema.outbox.stream_name, streamName))
      .get()?.count ?? 0

    db.update(schema.streamManifest)
      .set({
        current_epoch: toEpoch,
        earliest_offset: snapshot.snapshotOffset,
        latest_snapshot_offset: snapshot.snapshotOffset,
        latest_snapshot_epoch: toEpoch,
        latest_snapshot_event_count: snapshot.eventCount,
        last_compacted_at: new Date().toISOString(),
        compaction_count: manifest.compaction_count + 1,
        total_events_compacted: manifest.total_events_compacted + deleteResult,
        updated_at: new Date().toISOString(),
      })
      .where(eq(schema.streamManifest.stream_name, streamName))
      .run()

    const durationMs = Date.now() - startTime

    // Update compaction history with success
    db.update(schema.compactionHistory)
      .set({
        snapshot_offset: snapshot.snapshotOffset,
        snapshot_event_count: snapshot.eventCount,
        events_removed: deleteResult,
        events_retained: retainedCount,
        duration_ms: durationMs,
        status: 'success',
        completed_at: new Date().toISOString(),
      })
      .where(eq(schema.compactionHistory.id, Number(historyId)))
      .run()

    console.log(
      `[compaction] Completed in ${durationMs}ms: ` +
      `${deleteResult} events removed, ${retainedCount} retained`
    )

    return {
      streamName,
      fromEpoch,
      toEpoch,
      eventsRemoved: deleteResult,
      eventsRetained: retainedCount,
      snapshotEventCount: snapshot.eventCount,
      durationMs,
      newEarliestOffset: snapshot.snapshotOffset,
    }
  } catch (error) {
    // Record failure in history
    db.update(schema.compactionHistory)
      .set({
        status: 'failed',
        error_message: error instanceof Error ? error.message : String(error),
        completed_at: new Date().toISOString(),
      })
      .where(eq(schema.compactionHistory.id, Number(historyId)))
      .run()

    throw new CompactionError(
      `Compaction failed: ${error instanceof Error ? error.message : String(error)}`,
      'COMPACTION_FAILED',
      error
    )
  }
}

/**
 * Publish a reset control message to the stream
 */
async function publishResetMessage(
  db: HubDatabase,
  streamName: string,
  epoch: number,
  snapshotOffset: string
): Promise<void> {
  const resetEvent = {
    headers: {
      control: 'reset',
      epoch,
      offset: snapshotOffset,
      timestamp: new Date().toISOString(),
    },
  }

  db.insert(schema.outbox)
    .values({
      stream_name: streamName,
      event_json: JSON.stringify(resetEvent),
      epoch,
      schema_version: 1,
      txid: `reset_${epoch}_${Date.now()}`,
      created_at: new Date().toISOString(),
    })
    .run()

  console.log(`[compaction] Reset control message published (epoch ${epoch})`)
}

/**
 * Get or create stream manifest
 */
function getOrCreateManifest(
  db: HubDatabase,
  streamName: string
): schema.StreamManifest {
  let manifest = db
    .select()
    .from(schema.streamManifest)
    .where(eq(schema.streamManifest.stream_name, streamName))
    .get()

  if (!manifest) {
    const now = new Date().toISOString()
    db.insert(schema.streamManifest)
      .values({
        stream_name: streamName,
        current_epoch: 1,
        earliest_offset: '-1',
        created_at: now,
        updated_at: now,
      })
      .run()

    manifest = db
      .select()
      .from(schema.streamManifest)
      .where(eq(schema.streamManifest.stream_name, streamName))
      .get()!
  }

  return manifest
}

/**
 * Compaction-specific error
 */
export class CompactionError extends Error {
  constructor(
    message: string,
    public code: string,
    public cause?: unknown
  ) {
    super(message)
    this.name = 'CompactionError'
  }
}
```

### Transaction Boundaries

**Critical for atomicity:**

1. **Snapshot generation** - Read-only, no transaction needed
2. **Snapshot publication** - One transaction writes all snapshot events to outbox
3. **Reset publication** - Single INSERT, implicitly atomic
4. **Old event deletion** - Wrapped in transaction to ensure all-or-nothing
5. **Manifest update** - Single UPDATE, implicitly atomic

If any step fails, the compaction history records the failure. Old events remain in place, and clients continue operating normally.

---

## 410 Gone Implementation

### Response Format

When a client requests events with an offset older than `earliest_offset`, return HTTP 410 Gone with recovery information:

```typescript
// HTTP 410 response body
{
  "error": "Offset is before earliest retained position",
  "code": "OFFSET_TOO_OLD",
  "streamName": "outbox",
  "requestedOffset": "1234",
  "earliestOffset": "5678",
  "currentEpoch": 2,
  "message": "Stream was compacted. Resume from 'earliestOffset' or use offset=-1 to restart from beginning."
}
```

### Publisher Validation

Update `OutboxPublisher` to validate offsets before serving:

```typescript
// packages/hub/src/streams/publisher.ts

import type { StreamManifest } from '../db/drizzle-schema'

/**
 * Validate that requested offset is within valid range
 * 
 * @returns null if valid, or 410 error response if stale
 */
export function validateOffset(
  requestedOffset: string,
  manifest: StreamManifest
): Offset410Response | null {
  // Special case: "-1" means "from beginning", always valid
  if (requestedOffset === '-1') {
    return null
  }

  // Parse offset as outbox row ID (we use ID as offset)
  const offsetId = parseInt(requestedOffset, 10)
  const earliestId = parseInt(manifest.earliest_offset, 10)

  if (isNaN(offsetId)) {
    // Invalid offset format, but not a 410 case
    return null
  }

  if (manifest.earliest_offset !== '-1' && offsetId < earliestId) {
    // Offset is before earliest retained - return 410
    return {
      error: 'Offset is before earliest retained position',
      code: 'OFFSET_TOO_OLD',
      streamName: manifest.stream_name,
      requestedOffset,
      earliestOffset: manifest.earliest_offset,
      currentEpoch: manifest.current_epoch,
      message:
        `Stream was compacted. Resume from 'earliestOffset' or use offset=-1 ` +
        `to restart from beginning.`,
    }
  }

  return null
}

export interface Offset410Response {
  error: string
  code: 'OFFSET_TOO_OLD'
  streamName: string
  requestedOffset: string
  earliestOffset: string
  currentEpoch: number
  message: string
}
```

### Integration with DurableStream Server

Extend the HTTP handler that serves stream reads:

```typescript
// In HTTP server (e.g., Hono or Express route)

app.get('/v1/stream/:streamName', async (c) => {
  const streamName = c.req.param('streamName')
  const offset = c.req.query('offset') || '-1'

  // Get manifest to validate offset
  const manifest = await getStreamManifest(db, streamName)

  // Validate offset
  const validationError = validateOffset(offset, manifest)
  if (validationError) {
    return c.json(validationError, 410)
  }

  // Proceed with normal read logic
  // ... (existing OutboxPublisher code)
})
```

### Client Handling

Clients should detect 410 and recover automatically:

```typescript
// Pseudocode for client-side handling

async function consumeStream(url: string, lastOffset: string) {
  try {
    const response = await fetch(`${url}?offset=${lastOffset}`)
    
    if (response.status === 410) {
      const error = await response.json()
      console.warn(
        `Stream compacted (epoch ${error.currentEpoch}). ` +
        `Restarting from offset ${error.earliestOffset}`
      )
      
      // Clear local StreamDB state
      await streamDB.clear()
      
      // Restart from earliest valid offset
      return consumeStream(url, error.earliestOffset)
    }
    
    // Handle normal response
    // ...
  } catch (err) {
    // Handle other errors
  }
}
```

**Design principle: Define errors away**

The 410 response includes everything the client needs to recover (`earliestOffset`). The client doesn't need to figure out "what now?" - the error tells them exactly what to do.

---

## Epoch Rotation & Triggers

### Retention Policies

Define when compaction should occur:

```typescript
// packages/hub/src/streams/retention.ts

export interface RetentionPolicy {
  /** Maximum age in milliseconds before compaction */
  maxAgeMs?: number
  
  /** Maximum number of events before compaction */
  maxEvents?: number
  
  /** Minimum epochs to retain (never compact if epoch < this) */
  minEpochs?: number
  
  /** Minimum time between compactions (ms) */
  minCompactionIntervalMs?: number
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  maxAgeMs: 7 * 24 * 60 * 60 * 1000, // 7 days
  maxEvents: 10_000,
  minEpochs: 2,
  minCompactionIntervalMs: 24 * 60 * 60 * 1000, // 1 day
}

/**
 * Check if a stream should be compacted based on policy
 */
export function shouldCompact(
  manifest: StreamManifest,
  policy: RetentionPolicy = DEFAULT_RETENTION_POLICY
): { should: boolean; reason?: string } {
  // Don't compact if minimum epoch not reached
  if (policy.minEpochs && manifest.current_epoch < policy.minEpochs) {
    return { should: false, reason: 'Minimum epochs not reached' }
  }

  // Don't compact if we just compacted recently
  if (policy.minCompactionIntervalMs && manifest.last_compacted_at) {
    const timeSinceCompaction =
      Date.now() - new Date(manifest.last_compacted_at).getTime()
    
    if (timeSinceCompaction < policy.minCompactionIntervalMs) {
      return {
        should: false,
        reason: `Compacted ${Math.round(timeSinceCompaction / 1000 / 60)}m ago`,
      }
    }
  }

  // Check event count threshold
  if (policy.maxEvents) {
    const currentEventCount = manifest.total_events_published - 
      manifest.total_events_compacted
    
    if (currentEventCount >= policy.maxEvents) {
      return {
        should: true,
        reason: `Event count ${currentEventCount} >= ${policy.maxEvents}`,
      }
    }
  }

  // Check age threshold
  if (policy.maxAgeMs && manifest.created_at) {
    const age = Date.now() - new Date(manifest.created_at).getTime()
    if (age >= policy.maxAgeMs) {
      return {
        should: true,
        reason: `Age ${Math.round(age / 1000 / 60 / 60)}h >= ${Math.round(policy.maxAgeMs / 1000 / 60 / 60)}h`,
      }
    }
  }

  return { should: false, reason: 'No policy threshold exceeded' }
}
```

### Scheduled Compaction

Integrate with existing scheduler system:

```typescript
// packages/hub/src/scheduler/functions/compact-streams.ts

import type { HubDatabase } from '../../db/drizzle-client'
import { compactStream } from '../../streams/compaction'
import { shouldCompact } from '../../streams/retention'
import * as schema from '../../db/drizzle-schema'

/**
 * Scheduled function: check all streams and compact if needed
 * 
 * Run this on a schedule (e.g., every hour) to automatically compact
 * streams based on their retention policies.
 */
export async function compactStreamsFunction(
  db: HubDatabase,
  config?: { dryRun?: boolean }
): Promise<CompactionReport> {
  const startTime = Date.now()
  const report: CompactionReport = {
    streamsChecked: 0,
    streamsCompacted: 0,
    streamsFailed: 0,
    totalEventsRemoved: 0,
    totalDurationMs: 0,
    details: [],
  }

  // Get all stream manifests
  const manifests = db.select().from(schema.streamManifest).all()
  report.streamsChecked = manifests.length

  for (const manifest of manifests) {
    // Parse retention policy (if custom one set)
    const policy = manifest.retention_policy
      ? JSON.parse(manifest.retention_policy)
      : undefined

    // Check if compaction is needed
    const check = shouldCompact(manifest, policy)
    
    if (!check.should) {
      report.details.push({
        streamName: manifest.stream_name,
        action: 'skipped',
        reason: check.reason,
      })
      continue
    }

    // Compact (unless dry run)
    if (config?.dryRun) {
      report.details.push({
        streamName: manifest.stream_name,
        action: 'would_compact',
        reason: check.reason,
      })
      continue
    }

    try {
      const result = await compactStream(db, manifest.stream_name)
      report.streamsCompacted++
      report.totalEventsRemoved += result.eventsRemoved
      report.totalDurationMs += result.durationMs
      
      report.details.push({
        streamName: manifest.stream_name,
        action: 'compacted',
        reason: check.reason,
        eventsRemoved: result.eventsRemoved,
        durationMs: result.durationMs,
      })
    } catch (error) {
      report.streamsFailed++
      report.details.push({
        streamName: manifest.stream_name,
        action: 'failed',
        reason: check.reason,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  report.totalDurationMs = Date.now() - startTime
  return report
}

interface CompactionReport {
  streamsChecked: number
  streamsCompacted: number
  streamsFailed: number
  totalEventsRemoved: number
  totalDurationMs: number
  details: Array<{
    streamName: string
    action: 'skipped' | 'would_compact' | 'compacted' | 'failed'
    reason?: string
    eventsRemoved?: number
    durationMs?: number
    error?: string
  }>
}
```

### Manual Compaction API

Expose HTTP endpoint for on-demand compaction:

```typescript
// In HTTP server

app.post('/v1/admin/compact/:streamName', async (c) => {
  const streamName = c.req.param('streamName')
  
  try {
    const result = await compactStream(db, streamName)
    return c.json({
      success: true,
      result,
    })
  } catch (error) {
    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      500
    )
  }
})
```

---

## Client Recovery Flow

### State Protocol Reset Handling

Clients using `@durable-streams/state` get automatic reset handling:

```typescript
// This code is in @durable-streams/state, shown for reference

// In StreamDB event dispatcher
if (event.headers?.control === 'reset') {
  // Truncate all collections
  for (const handler of this.handlers.values()) {
    handler.truncate()
  }
  
  // Clear key tracking
  for (const keys of this.existingKeys.values()) {
    keys.clear()
  }
  
  this.pendingHandlers.clear()
  this.isUpToDate = false
  
  // Resume from offset in reset message
  const newOffset = event.headers.offset
  this.resumeFrom(newOffset)
}
```

### Complete Recovery Sequence

```
┌────────────────────────────────────────────────────────────────┐
│ 1. Client polls stream at last known offset (e.g., "1234")    │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 2. Server checks: is 1234 < earliest_offset (5678)?           │
│    YES → Return 410 Gone with earliestOffset=5678             │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 3. Client detects 410, clears local StreamDB                  │
│    streamDB.clear()                                            │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 4. Client resumes from earliestOffset (5678)                  │
│    First events are snapshot events (op="snapshot")           │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 5. StreamDB processes snapshot events → rebuilds state        │
│    Each snapshot event is an upsert into collections          │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 6. Client encounters reset control message                    │
│    StreamDB clears again (idempotent if already cleared)      │
└────────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────────────┐
│ 7. Client continues processing new events (epoch=2)           │
│    Normal streaming resumes                                   │
└────────────────────────────────────────────────────────────────┘
```

### Client-Side Utilities

Provide helpers for robust 410 handling:

```typescript
// packages/client/src/hooks/useRobustStream.ts

/**
 * Hook that wraps StreamDB with automatic 410 recovery
 */
export function useRobustStream(streamUrl: string) {
  const [isRecovering, setIsRecovering] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const stream = useMemo(() => {
    const options = {
      url: streamUrl,
      onError: async (err: unknown) => {
        // Check if this is a 410 Gone error
        if (err instanceof Response && err.status === 410) {
          setIsRecovering(true)
          const body = await err.json()
          
          console.warn(
            `Stream compacted (epoch ${body.currentEpoch}), recovering...`
          )
          
          // StreamDB will automatically restart from earliestOffset
          // after clearing its state (handled by State Protocol reset)
          
          setIsRecovering(false)
        } else {
          setError(err instanceof Error ? err : new Error(String(err)))
        }
      },
    }
    
    return createStreamDB({ ...options, schema: stateSchema })
  }, [streamUrl])

  return { db: stream, isRecovering, error }
}
```

---

## Migration Strategy

### Phase 1: Schema Migration

Add new columns and tables without disrupting existing system:

```sql
-- Migration: Add epoch tracking to outbox
ALTER TABLE outbox ADD COLUMN epoch INTEGER NOT NULL DEFAULT 1;
ALTER TABLE outbox ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE outbox ADD COLUMN compacted_at TEXT;

-- Create index for epoch queries
CREATE INDEX idx_outbox_epoch ON outbox(stream_name, epoch, id);

-- Create manifest table
CREATE TABLE stream_manifest (
  stream_name TEXT PRIMARY KEY,
  current_epoch INTEGER NOT NULL DEFAULT 1,
  earliest_offset TEXT NOT NULL DEFAULT '-1',
  latest_offset TEXT,
  latest_snapshot_offset TEXT,
  latest_snapshot_epoch INTEGER,
  latest_snapshot_event_count INTEGER,
  retention_policy TEXT,
  last_compacted_at TEXT,
  compaction_count INTEGER NOT NULL DEFAULT 0,
  total_events_published INTEGER NOT NULL DEFAULT 0,
  total_events_compacted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_manifest_compaction ON stream_manifest(last_compacted_at, current_epoch);

-- Create compaction history table
CREATE TABLE compaction_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_name TEXT NOT NULL,
  from_epoch INTEGER NOT NULL,
  to_epoch INTEGER NOT NULL,
  from_offset TEXT NOT NULL,
  to_offset TEXT NOT NULL,
  snapshot_offset TEXT,
  snapshot_event_count INTEGER,
  events_removed INTEGER NOT NULL,
  events_retained INTEGER NOT NULL,
  duration_ms INTEGER,
  status TEXT NOT NULL,
  error_message TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX idx_compaction_history_stream ON compaction_history(stream_name, started_at);

-- Populate manifest for existing streams
INSERT INTO stream_manifest (stream_name, current_epoch, earliest_offset, created_at, updated_at)
SELECT DISTINCT 
  stream_name,
  1 as current_epoch,
  '-1' as earliest_offset,
  MIN(created_at) as created_at,
  DATETIME('now') as updated_at
FROM outbox
GROUP BY stream_name;
```

### Phase 2: Backwards Compatibility

Ensure old events (epoch=1) work with new code:

- Default epoch=1 for existing rows ✅
- Publisher handles missing manifest (creates on-the-fly) ✅
- Offset validation treats `-1` as always valid ✅

No breaking changes to existing clients.

### Phase 3: Gradual Rollout

1. **Deploy schema changes** - Run migration, no behavior change
2. **Deploy validation code** - Start checking offsets, but don't compact yet
3. **Test 410 responses** - Manually trigger 410 in staging, verify clients recover
4. **Enable scheduled compaction** - Start with conservative policy (30 days, 100k events)
5. **Monitor & tune** - Adjust policies based on metrics

---

## Implementation Phases

### Phase 1: Foundation (Week 1)

**Goal:** Schema and core types in place

- [ ] Database migration script
- [ ] Drizzle schema extensions (outbox, streamManifest, compactionHistory)
- [ ] TypeScript interfaces and types
- [ ] Basic manifest CRUD operations

**Deliverable:** Schema migrated, no compaction yet

### Phase 2: Snapshot Generation (Week 1-2)

**Goal:** Create snapshots (don't compact yet)

- [ ] `generateSnapshot()` function
- [ ] `publishSnapshot()` function
- [ ] Manual API endpoint: `POST /admin/snapshot/:streamName`
- [ ] Tests for snapshot generation

**Deliverable:** Can create snapshots on-demand, stored in outbox

### Phase 3: Compaction Logic (Week 2)

**Goal:** Full compaction workflow

- [ ] `compactStream()` function
- [ ] Reset message publication
- [ ] Old event deletion
- [ ] Manifest updates
- [ ] Compaction history recording
- [ ] Error handling and rollback

**Deliverable:** Can compact streams manually via API

### Phase 4: Offset Validation (Week 2-3)

**Goal:** 410 Gone responses

- [ ] `validateOffset()` function
- [ ] HTTP 410 response format
- [ ] Integration with DurableStream server
- [ ] Client-side 410 detection (docs/examples)

**Deliverable:** Stale offsets return 410 with recovery info

### Phase 5: Retention Policies (Week 3)

**Goal:** Automated compaction triggers

- [ ] `RetentionPolicy` interface and defaults
- [ ] `shouldCompact()` evaluation logic
- [ ] Scheduled compaction function
- [ ] Integration with existing scheduler
- [ ] Manual compaction API

**Deliverable:** Streams automatically compacted based on policy

### Phase 6: Observability (Week 4)

**Goal:** Metrics and monitoring

- [ ] Compaction metrics (events removed, duration, etc.)
- [ ] Dashboard for compaction history
- [ ] Alerts for failed compactions
- [ ] Retention policy tuning guidance

**Deliverable:** Full visibility into compaction operations

---

## Testing Strategy

### Unit Tests

```typescript
// packages/hub/src/streams/snapshots.test.ts

describe('generateSnapshot', () => {
  it('should generate snapshot events for all collections', async () => {
    // Arrange: populate DB with test data
    const db = setupTestDB()
    db.insert(threads).values({ id: 'th_1', title: 'Test', ... })
    db.insert(messages).values({ id: 'msg_1', thread_id: 'th_1', ... })
    
    // Act
    const snapshot = await generateSnapshot(db, 'outbox')
    
    // Assert
    expect(snapshot).toHaveLength(2)
    expect(snapshot[0]).toMatchObject({
      type: 'thread',
      op: 'snapshot',
      key: 'th_1',
    })
  })
})

// packages/hub/src/streams/compaction.test.ts

describe('compactStream', () => {
  it('should compact old events and update epoch', async () => {
    // Arrange
    const db = setupTestDB()
    await seedOutboxEvents(db, 1000, { epoch: 1 })
    
    // Act
    const result = await compactStream(db, 'outbox')
    
    // Assert
    expect(result.fromEpoch).toBe(1)
    expect(result.toEpoch).toBe(2)
    expect(result.eventsRemoved).toBeGreaterThan(0)
    
    const manifest = await getManifest(db, 'outbox')
    expect(manifest.current_epoch).toBe(2)
  })
  
  it('should handle compaction failure gracefully', async () => {
    // Arrange: inject failure in snapshot step
    const db = setupTestDB()
    jest.spyOn(snapshots, 'publishSnapshot').mockRejectedValue(new Error('Snapshot failed'))
    
    // Act & Assert
    await expect(compactStream(db, 'outbox')).rejects.toThrow('Snapshot failed')
    
    // Verify: manifest unchanged, history recorded
    const manifest = await getManifest(db, 'outbox')
    expect(manifest.current_epoch).toBe(1)
    
    const history = await getCompactionHistory(db, 'outbox')
    expect(history[0].status).toBe('failed')
  })
})
```

### Integration Tests

```typescript
// packages/hub/src/streams/integration.test.ts

describe('Compaction Integration', () => {
  it('should compact stream and allow client recovery', async () => {
    // Arrange: Setup hub and client
    const hub = await startTestHub()
    const client = createStreamDB({ url: hub.streamUrl, schema: stateSchema })
    
    // Add data to hub
    await hub.db.insert(threads).values({ id: 'th_1', ... })
    await hub.waitForPublish()
    
    // Client syncs
    await client.waitForSync()
    expect(client.threads.size).toBe(1)
    
    // Act: Compact stream
    await compactStream(hub.db, 'outbox')
    await hub.waitForPublish()
    
    // New client starts (simulates reconnect after compaction)
    const newClient = createStreamDB({ url: hub.streamUrl, schema: stateSchema })
    await newClient.waitForSync()
    
    // Assert: New client has correct state
    expect(newClient.threads.size).toBe(1)
    expect(newClient.threads.get('th_1')?.title).toBe(...)
  })
  
  it('should return 410 for stale offset', async () => {
    // Arrange
    const hub = await startTestHub()
    const oldOffset = '100'
    
    // Compact, making offset 100 stale
    await compactStream(hub.db, 'outbox')
    
    // Act: Request stale offset
    const response = await fetch(`${hub.streamUrl}?offset=${oldOffset}`)
    
    // Assert
    expect(response.status).toBe(410)
    const body = await response.json()
    expect(body.code).toBe('OFFSET_TOO_OLD')
    expect(body.earliestOffset).not.toBe(oldOffset)
  })
})
```

### Load Tests

Verify compaction performance at scale:

```typescript
describe('Compaction Performance', () => {
  it('should compact 100k events in < 5 seconds', async () => {
    const db = setupTestDB()
    await seedOutboxEvents(db, 100_000, { epoch: 1 })
    
    const startTime = Date.now()
    const result = await compactStream(db, 'outbox')
    const duration = Date.now() - startTime
    
    expect(duration).toBeLessThan(5000)
    expect(result.eventsRemoved).toBeGreaterThan(90_000)
  })
})
```

---

## Appendix

### A. State Protocol Event Format Reference

```typescript
// Insert event (normal operation)
{
  "type": "thread",        // Collection name
  "op": "insert",          // Operation type
  "key": "th_abc123",      // Primary key
  "value": { ... },        // Full entity
  "timestamp": "2026-01-06T15:00:00Z"
}

// Update event
{
  "type": "thread",
  "op": "update",
  "key": "th_abc123",
  "value": { "title": "Updated Title" }, // Changed fields only
  "timestamp": "2026-01-06T15:01:00Z"
}

// Delete event
{
  "type": "thread",
  "op": "delete",
  "key": "th_abc123",
  "timestamp": "2026-01-06T15:02:00Z"
}

// Snapshot event (used in compaction)
{
  "type": "thread",
  "op": "snapshot",        // Special op: rebuild state from this
  "key": "th_abc123",
  "value": { ... },        // Full entity at snapshot time
  "timestamp": "2026-01-06T15:03:00Z"
}

// Control event: reset
{
  "headers": {
    "control": "reset",
    "epoch": 2,
    "offset": "5678",
    "timestamp": "2026-01-06T15:04:00Z"
  }
}
```

### B. Sample Retention Policies

```typescript
// Conservative: long retention, infrequent compaction
const CONSERVATIVE_POLICY: RetentionPolicy = {
  maxAgeMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  maxEvents: 100_000,
  minCompactionIntervalMs: 7 * 24 * 60 * 60 * 1000, // 1 week
}

// Aggressive: short retention, frequent compaction
const AGGRESSIVE_POLICY: RetentionPolicy = {
  maxAgeMs: 24 * 60 * 60 * 1000, // 1 day
  maxEvents: 10_000,
  minCompactionIntervalMs: 60 * 60 * 1000, // 1 hour
}

// Development: compact often for testing
const DEV_POLICY: RetentionPolicy = {
  maxEvents: 100,
  minCompactionIntervalMs: 0, // No cooldown
}
```

### C. Compaction Metrics

Track these metrics for observability:

| Metric | Description | Alert Threshold |
|--------|-------------|----------------|
| `compaction_duration_ms` | Time to compact a stream | > 10 seconds |
| `compaction_failure_rate` | % of compactions that fail | > 5% |
| `events_removed_per_compaction` | Effectiveness of compaction | < 1000 (too frequent) |
| `client_410_rate` | How often clients hit 410 | > 1% (policy too aggressive) |
| `stream_size_after_compaction` | Outbox size post-compaction | > 50k (not effective) |

### D. FAQ

**Q: What happens if compaction fails mid-way?**

A: Old events remain in place. Clients continue working. The compaction history table records the failure. Retry on next scheduled run.

**Q: Can multiple compactions run concurrently?**

A: No. Use advisory locks or check `status='started'` in compaction_history before starting.

**Q: What if a client is offline during compaction?**

A: When it comes back online, it requests its last offset. Server returns 410. Client clears state and rebuilds from snapshot. Same as always-online case.

**Q: Do we need to compact immediately when threshold is hit?**

A: No. Scheduled compaction checks every hour and compacts streams that meet criteria. Exact timing isn't critical.

**Q: Can we restore a stream to a previous epoch?**

A: No. Compaction is irreversible (old events are deleted). Consider database backups for disaster recovery.

**Q: How do we test 410 handling in local development?**

A: Manual API: `POST /admin/compact/outbox` triggers compaction. Then use old offset in client to trigger 410.

---

## Glossary

- **Epoch**: Generation number for a stream, incremented on each compaction
- **Snapshot**: Point-in-time copy of all state, encoded as State Protocol events
- **Compaction**: Deleting old events and replacing with a snapshot
- **410 Gone**: HTTP status for "offset is before earliest retained position"
- **Offset**: Position in stream (we use outbox row ID)
- **Earliest offset**: First valid offset after compaction
- **Manifest**: Metadata about a stream (epoch, offsets, policies)
- **Reset message**: State Protocol control message signaling clients to clear state

---

## Implementation Plan

### Overview

This section provides a detailed, phased implementation roadmap for the epoch-based compaction system. The plan covers database migrations, service implementation, client updates, testing, and rollout strategy.

**Timeline:** 4-5 weeks for complete implementation and rollout

**Dependencies:**
- Drizzle ORM (existing)
- @durable-streams/state (existing)
- SQLite database (existing)
- Existing outbox publisher infrastructure

---

### Phase 1: Schema Migrations & Foundation (Week 1)

#### Goals
- Add epoch tracking columns to outbox table
- Create stream manifest and compaction history tables
- Ensure backward compatibility with existing data
- No behavior changes yet - just schema preparation

#### Tasks

**1.1 Create Drizzle Migration for Outbox Table** (4 hours)

**File:** `packages/hub/src/db/migrations/YYYY-MM-DD_add_epoch_tracking.sql`

```sql
-- Add epoch tracking to outbox
ALTER TABLE outbox ADD COLUMN epoch INTEGER NOT NULL DEFAULT 1;
ALTER TABLE outbox ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE outbox ADD COLUMN compacted_at TEXT;

-- Create index for epoch-based queries
CREATE INDEX idx_outbox_epoch ON outbox(stream_name, epoch, id);
```

**Validation:**
- Run migration on test database
- Verify existing rows get epoch=1
- Verify index created successfully
- Test rollback

**1.2 Create Stream Manifest Table** (4 hours)

```sql
-- Track stream metadata and compaction state
CREATE TABLE stream_manifest (
  stream_name TEXT PRIMARY KEY,
  current_epoch INTEGER NOT NULL DEFAULT 1,
  earliest_offset TEXT NOT NULL DEFAULT '-1',
  latest_offset TEXT,
  latest_snapshot_offset TEXT,
  latest_snapshot_epoch INTEGER,
  latest_snapshot_event_count INTEGER,
  retention_policy TEXT, -- JSON
  last_compacted_at TEXT,
  compaction_count INTEGER NOT NULL DEFAULT 0,
  total_events_published INTEGER NOT NULL DEFAULT 0,
  total_events_compacted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_manifest_compaction ON stream_manifest(last_compacted_at, current_epoch);

-- Populate with existing streams
INSERT INTO stream_manifest (stream_name, current_epoch, earliest_offset, created_at, updated_at)
SELECT DISTINCT 
  stream_name,
  1 as current_epoch,
  '-1' as earliest_offset,
  MIN(created_at) as created_at,
  DATETIME('now') as updated_at
FROM outbox
GROUP BY stream_name;
```

**1.3 Create Compaction History Table** (2 hours)

```sql
-- Audit log for compaction operations
CREATE TABLE compaction_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_name TEXT NOT NULL,
  from_epoch INTEGER NOT NULL,
  to_epoch INTEGER NOT NULL,
  from_offset TEXT NOT NULL,
  to_offset TEXT NOT NULL,
  snapshot_offset TEXT,
  snapshot_event_count INTEGER,
  events_removed INTEGER NOT NULL,
  events_retained INTEGER NOT NULL,
  duration_ms INTEGER,
  status TEXT NOT NULL, -- 'success' | 'failed' | 'rolled_back'
  error_message TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX idx_compaction_history_stream ON compaction_history(stream_name, started_at);
```

**1.4 Update Drizzle Schema Definitions** (4 hours)

**File:** `packages/hub/src/db/drizzle-schema.ts`

Add schema definitions for new columns and tables (see Database Schema Extensions section).

**1.5 Write Migration Tests** (4 hours)

```typescript
// packages/hub/src/db/migrations/__tests__/epoch-migration.test.ts

describe('Epoch Migration', () => {
  it('should add epoch columns with default values', () => {
    // Test migration applies cleanly
  })
  
  it('should preserve existing outbox data', () => {
    // Verify no data loss
  })
  
  it('should create manifest for existing streams', () => {
    // Verify manifest populated
  })
})
```

**Deliverables:**
- [ ] Migration files created and tested
- [ ] Drizzle schema updated
- [ ] Migration tests passing
- [ ] Migration applied to dev/staging databases
- [ ] Documentation updated with schema changes

**Success Criteria:**
- Migration runs successfully on fresh database
- Migration runs successfully on database with existing data
- All existing outbox events have epoch=1
- Stream manifest populated with one row per stream
- No breaking changes to existing queries

---

### Phase 2: Snapshot Generation Service (Week 1-2)

#### Goals
- Implement snapshot generation from current database state
- Publish snapshots to outbox
- Manual API endpoint for testing
- No automatic compaction yet

#### Tasks

**2.1 Implement Snapshot Generator** (8 hours)

**File:** `packages/hub/src/streams/snapshots.ts`

```typescript
export async function generateSnapshot(
  db: HubDatabase,
  streamName: string
): Promise<SnapshotEvent[]>

export async function publishSnapshot(
  db: HubDatabase,
  streamName: string,
  epoch: number
): Promise<SnapshotMetadata>
```

Implementation details in [Snapshot Generation](#snapshot-generation) section.

**2.2 Write Snapshot Tests** (6 hours)

```typescript
// packages/hub/src/streams/__tests__/snapshots.test.ts

describe('generateSnapshot', () => {
  it('should generate snapshot events for all collections')
  it('should handle empty collections')
  it('should use correct State Protocol format')
  it('should include all required fields')
})

describe('publishSnapshot', () => {
  it('should write snapshot events to outbox')
  it('should return correct metadata')
  it('should handle transaction failures')
  it('should wait for publication')
})
```

**2.3 Create Manual Snapshot API Endpoint** (4 hours)

```typescript
// In HTTP server (Hono)
app.post('/v1/admin/snapshot/:streamName', async (c) => {
  const streamName = c.req.param('streamName')
  const manifest = await getStreamManifest(db, streamName)
  
  const result = await publishSnapshot(db, streamName, manifest.current_epoch)
  
  return c.json({
    success: true,
    snapshot: result,
  })
})
```

**2.4 Integration Testing** (6 hours)

Test end-to-end snapshot generation:
1. Populate database with test data
2. Call snapshot API
3. Verify snapshot events in outbox
4. Verify events published to DurableStream
5. Verify client can consume snapshot events

**Deliverables:**
- [ ] Snapshot generation service implemented
- [ ] Unit tests passing (>90% coverage)
- [ ] Manual API endpoint working
- [ ] Integration tests passing
- [ ] Documentation with examples

**Success Criteria:**
- Can manually trigger snapshot generation
- Snapshot events written to outbox with correct format
- Snapshot events published successfully
- Client consuming snapshot rebuilds state correctly

---

### Phase 3: Compaction Service (Week 2)

#### Goals
- Implement full compaction workflow (snapshot + reset + delete)
- Handle errors and rollback gracefully
- Record compaction history
- Manual compaction API (no automation yet)

#### Tasks

**3.1 Implement Compaction Service** (10 hours)

**File:** `packages/hub/src/streams/compaction.ts`

```typescript
export async function compactStream(
  db: HubDatabase,
  streamName: string
): Promise<CompactionResult>
```

See [Compaction Workflow](#compaction-workflow) section for full implementation.

Key steps:
1. Validate stream can be compacted
2. Generate and publish snapshot
3. Publish reset control message
4. Delete old events (epoch < new_epoch)
5. Update manifest
6. Record compaction history

**3.2 Write Compaction Tests** (8 hours)

```typescript
// packages/hub/src/streams/__tests__/compaction.test.ts

describe('compactStream', () => {
  it('should compact old events and update epoch')
  it('should publish reset control message')
  it('should update manifest correctly')
  it('should record compaction history')
  it('should handle snapshot failure gracefully')
  it('should handle deletion failure gracefully')
  it('should not compact if insufficient events')
  it('should handle concurrent compaction attempts')
})
```

**3.3 Error Handling & Rollback** (6 hours)

Implement robust error handling:
- Transaction boundaries for atomic operations
- Compaction history records failures
- Old events preserved on failure
- Idempotent operations where possible

**3.4 Manual Compaction API** (4 hours)

```typescript
app.post('/v1/admin/compact/:streamName', async (c) => {
  try {
    const result = await compactStream(db, streamName)
    return c.json({ success: true, result })
  } catch (error) {
    return c.json({ 
      success: false, 
      error: error.message 
    }, 500)
  }
})
```

**3.5 Integration Testing** (8 hours)

Full compaction workflow testing:
1. Create stream with 10k events
2. Trigger compaction
3. Verify old events deleted
4. Verify snapshot exists
5. Verify reset message published
6. Verify manifest updated
7. Verify history recorded
8. Verify client can recover (next phase)

**Deliverables:**
- [ ] Compaction service implemented
- [ ] Error handling and rollback working
- [ ] Unit tests passing (>90% coverage)
- [ ] Manual compaction API working
- [ ] Integration tests passing
- [ ] Performance validated (10k events in <5s)

**Success Criteria:**
- Can manually compact any stream
- Old events deleted atomically
- Epoch incremented correctly
- Compaction history accurate
- No data loss on failure
- Performance acceptable (<5s for 10k events)

---

### Phase 4: Offset Validation & 410 Gone (Week 2-3)

#### Goals
- Validate offsets before serving events
- Return 410 Gone for stale offsets
- Include recovery information in 410 response
- Test with actual clients

#### Tasks

**4.1 Implement Offset Validation** (6 hours)

**File:** `packages/hub/src/streams/publisher.ts`

```typescript
export function validateOffset(
  requestedOffset: string,
  manifest: StreamManifest
): Offset410Response | null
```

See [410 Gone Implementation](#410-gone-implementation) section.

**4.2 Integrate with DurableStream Server** (6 hours)

Update HTTP handler for stream reads:

```typescript
app.get('/v1/stream/:streamName', async (c) => {
  const offset = c.req.query('offset') || '-1'
  const manifest = await getStreamManifest(db, streamName)
  
  // Validate offset
  const validationError = validateOffset(offset, manifest)
  if (validationError) {
    return c.json(validationError, 410)
  }
  
  // Proceed with normal read logic
  // ...
})
```

**4.3 Write Validation Tests** (4 hours)

```typescript
describe('validateOffset', () => {
  it('should return null for valid offset')
  it('should return 410 for offset before earliest')
  it('should allow -1 (stream start)')
  it('should include earliestOffset in response')
  it('should include currentEpoch in response')
})
```

**4.4 Client 410 Handling Documentation** (4 hours)

Create guide for client developers:
- What 410 means
- How to detect it
- What the response contains
- How to recover (see Phase 5 for implementation)

**4.5 Integration Testing** (6 hours)

Test 410 flow:
1. Create stream
2. Get current offset
3. Compact stream
4. Request old offset
5. Verify 410 response
6. Verify response includes recovery info

**Deliverables:**
- [ ] Offset validation implemented
- [ ] 410 Gone responses working
- [ ] Unit tests passing
- [ ] Integration tests passing
- [ ] Client documentation written

**Success Criteria:**
- Stale offsets return 410 with recovery info
- Valid offsets return data normally
- -1 always works
- Response format matches spec
- No false positives (valid offsets rejected)

---

### Phase 5: Client-Side Recovery (Week 3)

#### Goals
- Implement PersistentStreamDB wrapper
- Add offset persistence (localStorage/filesystem)
- Handle 410 Gone errors automatically
- Handle reset control messages
- Update web and TUI clients

#### Tasks

**5.1 Implement PersistentStreamDB Core** (12 hours)

**File:** `packages/core/src/streams/persistent-streamdb.ts`

See [PersistentStreamDB Design](#persistentstreamdb-design) in client-rebootstrap-design.md.

Key features:
- Load persisted offset on startup
- Save offset periodically
- Detect 410 errors and recover
- Detect reset messages and update epoch
- Expose state for UI feedback

**5.2 Implement Storage Adapters** (6 hours)

**Web (localStorage):**
`packages/web/src/lib/storage-adapter.ts`

**TUI (filesystem):**
`packages/client/src/lib/storage-adapter.ts`

See [Storage Adapters](#offset-persistence-strategy) section.

**5.3 Write Client Tests** (8 hours)

```typescript
describe('PersistentStreamDB', () => {
  it('should start from -1 if no persisted state')
  it('should load persisted offset on startup')
  it('should save offset periodically')
  it('should handle 410 Gone error')
  it('should handle reset control message')
  it('should save offset on close')
  it('should update epoch on reset')
})
```

**5.4 Update Web Client** (8 hours)

Update `packages/web/src/store/db.ts`:
- Replace `createStreamDB` with `createPersistentStreamDB`
- Add `preloadDB()` function
- Export stream state for UI

Create UI components:
- `StreamDBLoader.tsx` - Loading/recovery wrapper
- `RecoveryBanner.tsx` - In-app recovery notification

**5.5 Update TUI Client** (6 hours)

Update `packages/client/src/store/index.ts`:
- Similar changes as web client
- Use filesystem storage adapter
- Add status bar rendering for recovery state

**5.6 Integration Testing** (8 hours)

End-to-end client recovery testing:
1. Start client, verify offset saved
2. Restart client, verify loads from persisted offset
3. Compact server-side
4. Client reconnects with old offset
5. Verify 410 detected
6. Verify automatic recovery
7. Verify state rebuilt correctly

**Deliverables:**
- [ ] PersistentStreamDB implemented
- [ ] Storage adapters working
- [ ] Unit tests passing (>90% coverage)
- [ ] Web client updated
- [ ] TUI client updated
- [ ] Integration tests passing
- [ ] UI components working

**Success Criteria:**
- Clients persist offsets across restarts
- 410 errors recovered automatically
- Reset messages handled seamlessly
- UI shows recovery state
- No breaking changes to existing code
- Old clients (without update) still work

---

### Phase 6: Retention Policies & Automation (Week 3-4)

#### Goals
- Define retention policy framework
- Implement policy evaluation
- Schedule automatic compaction
- Add compaction monitoring

#### Tasks

**6.1 Implement Retention Policy Framework** (6 hours)

**File:** `packages/hub/src/streams/retention.ts`

```typescript
export interface RetentionPolicy {
  maxAgeMs?: number
  maxEvents?: number
  minEpochs?: number
  minCompactionIntervalMs?: number
}

export function shouldCompact(
  manifest: StreamManifest,
  policy: RetentionPolicy
): { should: boolean; reason?: string }
```

See [Retention Policies](#epoch-rotation--triggers) section.

**6.2 Implement Scheduled Compaction** (8 hours)

**File:** `packages/hub/src/scheduler/functions/compact-streams.ts`

```typescript
export async function compactStreamsFunction(
  db: HubDatabase,
  config?: { dryRun?: boolean }
): Promise<CompactionReport>
```

Integrates with existing scheduler system to run periodically.

**6.3 Write Policy Tests** (4 hours)

```typescript
describe('shouldCompact', () => {
  it('should compact when maxEvents exceeded')
  it('should compact when maxAge exceeded')
  it('should not compact if recently compacted')
  it('should respect minEpochs')
  it('should handle missing policy (use defaults)')
})
```

**6.4 Add Configuration UI/API** (6 hours)

Allow configuring retention policies per stream:

```typescript
app.put('/v1/admin/streams/:streamName/retention-policy', async (c) => {
  const policy = await c.req.json()
  await updateRetentionPolicy(db, streamName, policy)
  return c.json({ success: true })
})
```

**6.5 Integration with Scheduler** (4 hours)

Add compaction job to scheduler:

```typescript
// Run every hour
scheduler.register({
  name: 'compact-streams',
  schedule: '0 * * * *', // Every hour
  fn: () => compactStreamsFunction(db),
})
```

**6.6 Monitoring & Alerting** (6 hours)

Add metrics:
- Compaction duration
- Events removed per compaction
- Compaction failure rate
- Client 410 rate

**Deliverables:**
- [ ] Retention policy framework implemented
- [ ] Scheduled compaction working
- [ ] Unit tests passing
- [ ] Configuration API working
- [ ] Integrated with scheduler
- [ ] Metrics exposed

**Success Criteria:**
- Streams automatically compacted based on policy
- Policies configurable per stream
- Dry-run mode works for testing
- Metrics available for monitoring
- Failed compactions don't break scheduler

---

### Phase 7: Observability & Rollout (Week 4)

#### Goals
- Dashboard for compaction history
- Metrics and alerts
- Rollout to production
- Documentation and runbooks

#### Tasks

**7.1 Create Compaction Dashboard** (8 hours)

Web UI showing:
- Recent compaction history
- Per-stream compaction stats
- Current retention policies
- Manual compaction controls

**7.2 Add Metrics & Alerts** (6 hours)

Expose Prometheus-compatible metrics:
- `compaction_duration_seconds{stream}`
- `compaction_events_removed{stream}`
- `compaction_failures_total{stream}`
- `client_410_errors_total{stream}`

Set up alerts:
- Compaction duration >10s
- Compaction failure rate >5%
- Client 410 rate >1%

**7.3 Write Runbooks** (6 hours)

Documentation for operations:
- How to manually trigger compaction
- How to investigate compaction failures
- How to tune retention policies
- How to recover from disasters

**7.4 Gradual Rollout** (Planning + 1 week)

Rollout strategy:
1. Deploy schema changes (no behavior change)
2. Deploy validation code (returns 410, but no compaction)
3. Test 410 handling in staging with manual compaction
4. Enable scheduled compaction with conservative policy
5. Monitor metrics for 1 week
6. Tune policies based on data
7. Document and hand off

**7.5 Update Documentation** (4 hours)

Update project docs:
- Architecture overview
- Compaction system design
- Client recovery guide
- Operational runbook

**Deliverables:**
- [ ] Dashboard deployed
- [ ] Metrics exposed
- [ ] Alerts configured
- [ ] Runbooks written
- [ ] Documentation updated
- [ ] System rolled out to production

**Success Criteria:**
- Compaction running automatically in production
- No increase in client errors
- Storage growth rate reduced
- Team trained on operations
- Documentation complete

---

### Risk Assessment

#### Breaking Changes

| Risk | Severity | Mitigation |
|------|----------|------------|
| Migration corrupts existing data | High | Extensive testing on staging, database backups, rollback plan |
| 410 breaks old clients | Medium | Old clients continue working (start from -1), gradual client updates |
| Compaction deletes data incorrectly | High | Thorough testing, dry-run mode, compaction history audit trail |
| Performance degradation | Medium | Load testing, performance benchmarks, conservative policies |
| Epoch mismatch causes data loss | High | Client validates epoch, 410 includes recovery path, extensive testing |

#### Mitigation Strategies

**1. Database Migrations**
- Test migrations on copy of production data
- Take backup before migration
- Run migration in transaction (rollback on error)
- Verify data integrity after migration
- Have rollback script ready

**2. Backward Compatibility**
- Default epoch=1 for existing rows
- Old clients (without PersistentStreamDB) continue working
- 410 responses graceful (not 500 errors)
- Reset messages optional (clients work without them)

**3. Feature Flags**

Add feature flags for gradual rollout:

```typescript
const FEATURE_FLAGS = {
  ENABLE_OFFSET_VALIDATION: true,  // Start true
  ENABLE_COMPACTION: false,        // Start false
  ENABLE_SCHEDULED_COMPACTION: false, // Start false
}

// In code:
if (FEATURE_FLAGS.ENABLE_OFFSET_VALIDATION) {
  const error = validateOffset(offset, manifest)
  if (error) return c.json(error, 410)
}
```

**4. Rollback Strategy**

If issues detected:
1. Disable scheduled compaction (feature flag)
2. Investigate with compaction history
3. If needed, restore from backup
4. Roll back code changes
5. Keep schema changes (they're additive)

**5. Monitoring**

Track key metrics:
- Compaction success rate
- Client 410 rate
- Snapshot generation time
- Offset validation time
- Storage reduction

Set up alerts for anomalies.

---

### Testing Strategy

#### Unit Tests (Target: >90% coverage)

**Database Layer:**
- Schema migrations
- Manifest CRUD operations
- Compaction history recording

**Business Logic:**
- Snapshot generation
- Compaction workflow
- Retention policy evaluation
- Offset validation

**Client Layer:**
- PersistentStreamDB wrapper
- Storage adapters
- 410 error handling
- Reset message handling

#### Integration Tests

**Server-Side:**
- End-to-end compaction workflow
- Snapshot generation + publication
- Reset message publishing
- 410 response generation

**Client-Side:**
- 410 recovery flow
- Offset persistence across restarts
- Reset message handling
- Multi-stream support

**Full Stack:**
- Client connects → server compacts → client recovers
- Client offline during compaction → reconnects → gets 410 → recovers
- Multiple clients consuming same stream during compaction

#### Load Tests

**Compaction Performance:**
- 10k events: <5 seconds
- 100k events: <30 seconds
- 1M events: <5 minutes

**Client Recovery:**
- 410 detection: <100ms
- State rebuild: depends on snapshot size (acceptable: <10s for 10k entities)

**Concurrent Operations:**
- Multiple streams compacting simultaneously
- Compaction during high write load
- Client consumption during compaction

#### Manual Testing

**Scenarios:**
1. Happy path: compact → client recovers
2. Client offline during compaction
3. Compaction fails mid-way
4. Multiple compactions in sequence
5. Client with very old offset
6. Empty stream compaction
7. Stream with single event

**Browsers (Web Client):**
- Chrome
- Firefox
- Safari
- Edge

---

### Success Criteria

#### Phase 1: Schema Migrations
- [ ] Migrations run successfully on staging
- [ ] Existing data preserved
- [ ] No breaking changes to queries
- [ ] All tests passing

#### Phase 2: Snapshot Generation
- [ ] Can manually generate snapshots
- [ ] Snapshot events in correct format
- [ ] Client can consume and rebuild state
- [ ] Performance acceptable (<5s for 10k events)

#### Phase 3: Compaction Service
- [ ] Can manually compact streams
- [ ] Old events deleted atomically
- [ ] Epoch incremented correctly
- [ ] History recorded accurately
- [ ] No data loss on failure

#### Phase 4: 410 Gone
- [ ] Stale offsets return 410
- [ ] Response includes recovery info
- [ ] Valid offsets work normally
- [ ] No false positives

#### Phase 5: Client Recovery
- [ ] Offsets persisted across restarts
- [ ] 410 errors recovered automatically
- [ ] Reset messages handled
- [ ] UI shows recovery state
- [ ] No breaking changes for existing clients

#### Phase 6: Retention Policies
- [ ] Streams automatically compacted
- [ ] Policies configurable
- [ ] Metrics exposed
- [ ] No impact on normal operations

#### Phase 7: Production Rollout
- [ ] System running in production
- [ ] Storage growth reduced by >50%
- [ ] No increase in client errors
- [ ] Team trained on operations
- [ ] Documentation complete

---

### Task Breakdown with Effort Estimates

| Phase | Task | Effort | Dependencies |
|-------|------|--------|--------------|
| **1. Schema** | Outbox migration | 4h | None |
| | Manifest table | 4h | None |
| | History table | 2h | None |
| | Drizzle schema updates | 4h | Migrations |
| | Migration tests | 4h | Schema updates |
| **2. Snapshots** | Snapshot generator | 8h | Schema complete |
| | Snapshot tests | 6h | Generator |
| | Snapshot API | 4h | Generator |
| | Integration tests | 6h | API |
| **3. Compaction** | Compaction service | 10h | Snapshots complete |
| | Compaction tests | 8h | Service |
| | Error handling | 6h | Service |
| | Compaction API | 4h | Service |
| | Integration tests | 8h | API |
| **4. 410 Gone** | Offset validation | 6h | Compaction complete |
| | Server integration | 6h | Validation |
| | Validation tests | 4h | Integration |
| | Client docs | 4h | None |
| | Integration tests | 6h | Server integration |
| **5. Client** | PersistentStreamDB | 12h | 410 complete |
| | Storage adapters | 6h | Core |
| | Client tests | 8h | Core |
| | Update web client | 8h | Core |
| | Update TUI client | 6h | Core |
| | Integration tests | 8h | Client updates |
| **6. Policies** | Policy framework | 6h | Compaction complete |
| | Scheduled compaction | 8h | Policies |
| | Policy tests | 4h | Framework |
| | Configuration API | 6h | Framework |
| | Scheduler integration | 4h | Scheduled compaction |
| | Monitoring | 6h | None |
| **7. Rollout** | Dashboard | 8h | All complete |
| | Metrics & alerts | 6h | Monitoring |
| | Runbooks | 6h | None |
| | Documentation | 4h | None |
| | Production rollout | 40h | Everything |
| **Total** | | **~240 hours** | **~6 weeks** |

### Timeline

```
Week 1:
  Mon-Wed: Phase 1 (Schema migrations)
  Thu-Fri: Phase 2 (Snapshots) - start

Week 2:
  Mon-Tue: Phase 2 (Snapshots) - complete
  Wed-Fri: Phase 3 (Compaction)

Week 3:
  Mon: Phase 3 (Compaction) - complete
  Tue-Wed: Phase 4 (410 Gone)
  Thu-Fri: Phase 5 (Client) - start

Week 4:
  Mon-Wed: Phase 5 (Client) - complete
  Thu-Fri: Phase 6 (Policies) - start

Week 5:
  Mon-Tue: Phase 6 (Policies) - complete
  Wed-Fri: Phase 7 (Observability)

Week 6:
  Mon-Fri: Production rollout, monitoring, tuning
```

**Buffer:** Add 1 week for unexpected issues, thorough testing, and team review.

**Total: 6-7 weeks from start to production**

---

### Dependencies Between Tasks

```
Schema Migrations
    ↓
Snapshot Generation
    ↓
Compaction Service
    ↓
410 Gone Implementation
    ↓
Client Recovery ←───┐
    ↓               │
Retention Policies  │
    ↓               │
Observability       │
    ↓               │
Production Rollout ─┘
```

**Critical Path:** Schema → Snapshots → Compaction → 410 → Client → Rollout

**Parallel Work Opportunities:**
- Client recovery can start as soon as 410 is available (doesn't need full compaction automation)
- Observability work can start anytime (independent)
- Documentation can be written in parallel with implementation

---

## References

- [Durable Streams Research Report](./durable-streams-epoch-compaction-research.md)
- [Client Rebootstrap Design](./client-rebootstrap-design.md)
- [State Protocol Spec](https://github.com/durable-streams/durable-streams/blob/main/packages/state/STATE-PROTOCOL.md)
- [Transactional Outbox Pattern](https://microservices.io/patterns/data/transactional-outbox.html)
- [SQLite Transaction Documentation](https://www.sqlite.org/lang_transaction.html)
