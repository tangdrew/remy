# Durable Streams Epoch/Compaction Research Report

**Date:** 2026-01-06  
**Researcher:** research-worker  
**Epic:** remy-qpgahh-mk2wkeq3vg0  
**Task:** remy-qpgahh-mk2wkeqarfk

---

## Executive Summary

**Key Finding:** The durable-streams protocol and reference implementations do NOT have built-in epoch tracking or log compaction. The protocol provides basic retention semantics (TTL/expiry) and a "reset" control message, but epoch-based compaction with safe client rebootstrap requires custom implementation on top of the base protocol.

**What's Available:**
- TTL/expiry-based automatic deletion of entire streams
- `reset` control message in the State Protocol for signaling state resets
- `410 Gone` response for stale offsets (protocol spec only, not fully implemented)
- Basic offset validation and sequencing

**What We Need to Build:**
- Epoch tracking and versioning
- Log compaction/truncation logic
- Snapshot generation and storage
- Safe client rebootstrap with epoch awareness
- Server-side retention policies beyond simple TTL

---

## 1. Existing Epoch/Compaction Support

### Protocol Level (PROTOCOL.md)

**Retention Semantics:**
- `Stream-TTL` header: Relative time-to-live in seconds
- `Stream-Expires-At` header: Absolute expiry time (RFC 3339)
- Servers **MAY** implement retention policies that drop old data while the stream continues
- `410 Gone` response code: Specified for when offset is before earliest retained position

**Quote from Protocol (Section 4):**
> "Servers **MAY** implement retention policies that drop data older than a certain age while the stream continues. If a stream is deleted a new stream **SHOULD NOT** be created at the same URL."

**Limitations:**
- No epoch or version identifier in protocol headers
- No compaction/truncation endpoints
- `410 Gone` semantics mentioned but left to implementation
- Retention is optional ("MAY implement") with no standard approach

### Server Implementation (@durable-streams/server 0.1.3)

**File-backed storage (file-store.ts):**
- Uses LMDB for metadata
- Append-only log files for stream data
- **NO compaction logic** - logs grow indefinitely
- **NO epoch tracking** in stream metadata
- TTL enforcement is passive (checks on access, not active cleanup)

**In-memory storage (store.ts):**
- Simple array of messages: `messages: Array<StreamMessage>`
- No retention beyond TTL expiry
- No compaction capabilities

**Server Types (types.ts):**
```typescript
export interface Stream {
  path: string
  contentType?: string
  messages: Array<StreamMessage>
  currentOffset: string
  lastSeq?: string
  ttlSeconds?: number        // TTL in seconds
  expiresAt?: string         // Absolute expiry
  createdAt: number
}
```

**Missing:**
- No `epoch` or `version` field
- No `compactedUpTo` or `snapshotOffset` field
- No segment/chunk management for partial retention
- No `410 Gone` implementation (would need earliest offset tracking)

### Client Implementation (@durable-streams/client 0.1.2)

**Offset Handling:**
- Treats offsets as opaque strings (correct per protocol)
- No special handling for epoch changes
- No detection of compaction/truncation events
- Relies on `Stream-Next-Offset` header for resumption

**Error Handling:**
- Generic `FetchError` for HTTP errors
- No specific handling for `410 Gone` (stale offset)
- No automatic recovery from epoch changes

---

## 2. Control Message Handling

### State Protocol (STATE-PROTOCOL.md)

**Control Messages Defined:**
```typescript
export type ControlEvent = {
  headers: {
    control: `snapshot-start` | `snapshot-end` | `reset`
    offset?: string
  }
}
```

**`reset` Control Message:**
- Purpose: Signal that clients SHOULD clear materialized state and restart
- Includes optional `offset` field for restart point
- Part of State Protocol extension, not base protocol

**Quote from State Protocol (Section 4.2.2):**
> "The `reset` control message signals that clients **SHOULD** clear their materialized state and restart from the indicated offset. This enables servers to signal state resets or schema migrations."

### Client Handling (@durable-streams/state)

**MaterializedState Class:**
```typescript
clear(): void {
  this.data.clear()
}
```

**StreamDB Event Dispatcher:**
```typescript
case `reset`:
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
  break
```

**How It Works:**
1. Server publishes `reset` control message to stream
2. StreamDB dispatcher detects control event
3. Calls `truncate()` on all TanStack DB collections
4. Clears internal state tracking
5. Marks stream as no longer up-to-date
6. Subsequent events rebuild state from scratch

**Limitations:**
- No epoch/version validation - relies on stream ordering
- No checksum or state verification
- Manual operation - server must explicitly publish reset message
- No automatic detection of compaction

---

## 3. Offset Behavior After Truncation

### Protocol Specification

**Section 6 (Offsets):**
- Offsets are opaque, lexicographically sortable strings
- Must be unique and strictly increasing
- Special value `-1` represents stream start
- Clients use `Stream-Next-Offset` from responses

**Section 5.5 (Read Stream - Catch-up):**
```
410 Gone: Offset is before the earliest retained position (retention/compaction)
```

**What's Specified:**
- Server SHOULD return `410 Gone` for stale offsets
- Client should detect this and potentially restart from beginning
- No guidance on how to communicate new valid offset range

**What's Missing:**
- How to discover earliest valid offset after compaction
- Whether to include `Stream-Earliest-Offset` header in 410 response
- Automatic recovery mechanisms
- Epoch/version to detect when compaction invalidates offset

### Current Implementation Gaps

**Server (@durable-streams/server):**
- Does NOT implement `410 Gone` for stale offsets
- Does NOT track earliest retained offset
- No validation that requested offset is within valid range
- Would silently return empty data or error for pre-compaction offsets

**Client (@durable-streams/client):**
- No special handling for `410 Gone` status
- Would treat as generic `FetchError`
- No automatic fallback to `-1` (stream start)
- No detection of compaction events

**Example Current Behavior (hypothetical):**
```typescript
// Client tries to resume from old offset
const res = await stream({
  url: "https://example.com/stream",
  offset: "123_000",  // This data was compacted away
  live: false
})

// Current behavior: Might return 404, 400, or empty array
// Protocol says: SHOULD return 410 Gone
// What we need: 410 Gone with guidance on recovery
```

---

## 4. Server-Side Capabilities

### Stream Truncation/Compaction

**Current Capabilities:** NONE

The reference server has no built-in support for:
- Truncating streams before a given offset
- Compacting old segments
- Merging/rewriting log files
- Removing obsolete data while preserving recent data

**What Would Be Needed:**
```typescript
// Hypothetical API (not implemented)
interface StreamStore {
  // Truncate stream data before this offset
  truncate(path: string, beforeOffset: string): void
  
  // Get earliest valid offset (for 410 Gone responses)
  getEarliestOffset(path: string): string
  
  // Write snapshot at current position
  createSnapshot(path: string): string // returns snapshot offset
  
  // Compact stream up to offset, preserving snapshot
  compact(path: string, upToOffset: string, snapshotOffset: string): void
}
```

### Epoch/Segment Management

**Current Capabilities:** NONE

No concept of:
- Epoch versions (v1, v2, etc.)
- Segment IDs or chunk boundaries
- Generation markers
- Compaction timestamps

**Server Metadata Currently:**
```typescript
interface Stream {
  path: string
  contentType?: string
  currentOffset: string  // Only "current" - no "earliest"
  lastSeq?: string
  ttlSeconds?: number
  expiresAt?: string
  createdAt: number
}
```

**What We'd Need to Add:**
```typescript
interface StreamWithEpoch {
  // ... existing fields
  epoch: number              // Current epoch/generation
  earliestOffset: string     // First valid offset after compaction
  snapshotOffset?: string    // Last snapshot position
  compactedAt?: number       // Last compaction timestamp
  retentionPolicy?: {
    maxAge?: number          // Keep data newer than X seconds
    maxSize?: number         // Keep last X bytes
    minOffset?: string       // Never delete before this offset
  }
}
```

### Publishing Control Messages

**Current Capabilities:** YES (manual)

The server supports publishing any JSON to streams, including control messages:

```typescript
// Server code can publish control messages
const stream = store.get("my-stream")
const resetMessage = {
  headers: {
    control: "reset",
    offset: "456_789"  // New starting offset after compaction
  }
}
await stream.append(JSON.stringify(resetMessage))
```

**Limitations:**
- Manual process - no built-in compaction workflow
- No coordination with actual data truncation
- No validation of offset validity
- Clients must handle reset manually

**Automated Compaction Flow (what we'd build):**
```typescript
async function compactStream(path: string, beforeOffset: string) {
  const stream = store.get(path)
  
  // 1. Create snapshot of current state
  const snapshot = await createSnapshot(stream)
  const snapshotOffset = await stream.append(snapshot)
  
  // 2. Publish reset control message
  await stream.append({
    headers: {
      control: "reset",
      offset: snapshotOffset
    }
  })
  
  // 3. Physically truncate old data
  await store.truncate(path, beforeOffset)
  
  // 4. Update metadata
  stream.epoch += 1
  stream.earliestOffset = snapshotOffset
  stream.compactedAt = Date.now()
}
```

---

## 5. Gaps & Limitations

### Critical Gaps

1. **No Epoch Tracking**
   - Can't distinguish between different compaction generations
   - Clients can't detect when their offset is from a previous epoch
   - No way to communicate "this stream was compacted, restart from new baseline"

2. **No Compaction Implementation**
   - File-backed store appends forever
   - No way to reclaim disk space without deleting entire stream
   - No segment/chunk management for partial retention

3. **Incomplete 410 Gone Semantics**
   - Protocol specifies it, server doesn't implement it
   - No mechanism to communicate earliest valid offset
   - Clients have no recovery path

4. **No Snapshot Support**
   - Can't create point-in-time snapshots
   - Can't compact log while preserving ability to rebuild state
   - Reset message relies on clients rebuilding from scratch

5. **Manual Control Message Publishing**
   - No atomic "compact and publish reset" operation
   - Race conditions possible between truncation and reset message
   - No validation of offset validity

### Minor Gaps

1. **No Active TTL Cleanup**
   - TTL checked on access, not proactively removed
   - Expired data still consumes storage until next access

2. **No Retention Policy Framework**
   - Protocol says "MAY implement" but gives no guidance
   - Each implementation invents its own approach

3. **No Offset Range Discovery**
   - Can't query "what's the earliest/latest valid offset?"
   - HEAD returns only current tail offset

4. **No Compaction Metrics**
   - No way to track compaction history
   - No visibility into retention policy effectiveness

---

## 6. Recommendations

### What We Need to Build for Remy Outbox

Based on the task context (outbox with epoch-based compaction), here's what we need to implement:

#### 1. **Server-Side: Epoch-Based Outbox Manager**

```typescript
interface OutboxManager {
  // Current epoch tracking
  currentEpoch: number
  earliestValidOffset: string
  
  // Publish event to outbox stream
  publish(event: OutboxEvent): Promise<string>
  
  // Create snapshot of current outbox state
  createSnapshot(): Promise<SnapshotMetadata>
  
  // Compact outbox, removing events before offset
  compact(beforeOffset: string): Promise<void>
  
  // Automatic compaction based on policy
  autoCompact(policy: RetentionPolicy): Promise<void>
}

interface RetentionPolicy {
  maxAge?: number        // Compact events older than X ms
  maxEvents?: number     // Keep only last X events
  minOffset?: string     // Never compact before this offset
}

interface SnapshotMetadata {
  offset: string         // Snapshot position in stream
  epoch: number          // Epoch when snapshot created
  timestamp: number      // When snapshot was created
  eventCount: number     // How many events in snapshot
}
```

#### 2. **Database Schema Extensions**

```sql
-- Extend outbox table
ALTER TABLE outbox ADD COLUMN epoch INTEGER DEFAULT 0;
ALTER TABLE outbox ADD COLUMN compacted_at TIMESTAMP;

-- Track compaction history
CREATE TABLE outbox_compaction_history (
  id SERIAL PRIMARY KEY,
  stream_name TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  compacted_at TIMESTAMP NOT NULL,
  earliest_offset TEXT NOT NULL,
  snapshot_offset TEXT,
  events_removed INTEGER
);

-- Track snapshots
CREATE TABLE outbox_snapshots (
  id SERIAL PRIMARY KEY,
  stream_name TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  snapshot_offset TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL,
  event_count INTEGER,
  snapshot_data JSONB  -- Full state at this point
);
```

#### 3. **Client-Side: Epoch-Aware Stream Consumer**

```typescript
interface EpochAwareStreamConsumer {
  // Track current epoch
  currentEpoch: number
  lastKnownOffset: string
  
  // Consume with epoch validation
  consume(opts: {
    offset?: string
    epoch?: number
    onReset?: (newEpoch: number, snapshotOffset: string) => Promise<void>
    onStaleOffset?: (earliest: string) => Promise<void>
  }): Promise<void>
}

// Usage
const consumer = new EpochAwareStreamConsumer({
  stream: outboxStream,
  onReset: async (newEpoch, snapshotOffset) => {
    // Clear local state
    await db.clearOutbox()
    // Rebuild from snapshot
    currentEpoch = newEpoch
    lastOffset = snapshotOffset
  },
  onStaleOffset: async (earliest) => {
    // Our offset is before earliest - restart from there
    console.warn("Offset too old, restarting from", earliest)
    lastOffset = earliest
  }
})
```

#### 4. **Compaction Workflow**

```typescript
async function compactOutbox(stream: string, policy: RetentionPolicy) {
  const outbox = await getOutboxManager(stream)
  
  // 1. Determine compaction point
  const compactBefore = await calculateCompactionOffset(policy)
  
  // 2. Create snapshot of current state
  const snapshot = await outbox.createSnapshot()
  
  // 3. Publish snapshot as special event
  await outbox.publish({
    type: "__snapshot__",
    data: snapshot.snapshot_data,
    headers: {
      epoch: snapshot.epoch,
      offset: snapshot.snapshot_offset
    }
  })
  
  // 4. Publish reset control message
  await outbox.publish({
    headers: {
      control: "reset",
      offset: snapshot.snapshot_offset,
      epoch: outbox.currentEpoch + 1
    }
  })
  
  // 5. Physically delete old events
  await db.query(`
    DELETE FROM outbox 
    WHERE stream_name = $1 
      AND id < (SELECT id FROM outbox WHERE offset = $2)
  `, [stream, compactBefore])
  
  // 6. Update epoch and metadata
  outbox.currentEpoch += 1
  outbox.earliestValidOffset = snapshot.snapshot_offset
  
  // 7. Record compaction
  await recordCompaction({
    stream,
    epoch: outbox.currentEpoch,
    earliest_offset: snapshot.snapshot_offset,
    snapshot_offset: snapshot.snapshot_offset
  })
}
```

#### 5. **410 Gone Response Handler**

```typescript
// Server-side: Return 410 for stale offsets
app.get("/v1/stream/:name", async (req, res) => {
  const { offset } = req.query
  const outbox = await getOutboxManager(req.params.name)
  
  if (offset && offset < outbox.earliestValidOffset) {
    return res.status(410).json({
      error: "Offset is before earliest retained position",
      code: "OFFSET_TOO_OLD",
      earliestOffset: outbox.earliestValidOffset,
      currentEpoch: outbox.currentEpoch,
      message: "Stream was compacted, resume from earliestOffset or use offset=-1"
    })
  }
  
  // ... normal read logic
})

// Client-side: Handle 410
const res = await fetch(streamUrl)
if (res.status === 410) {
  const { earliestOffset, currentEpoch } = await res.json()
  // Clear state and restart
  await clearLocalState()
  return consumeFrom(earliestOffset, currentEpoch)
}
```

### Implementation Priority

**Phase 1: Basic Compaction (No Epochs)**
- Add `earliestOffset` tracking to outbox
- Implement simple DELETE before offset
- Return 410 Gone for stale offsets
- Client fallback to `-1` on 410

**Phase 2: Snapshot Support**
- Snapshot table and generation
- Publish snapshots as special events
- Client snapshot restoration

**Phase 3: Epoch Tracking**
- Add epoch to outbox and streams
- Epoch increment on compaction
- Client epoch validation

**Phase 4: Automated Compaction**
- Retention policy framework
- Scheduled compaction jobs
- Metrics and monitoring

---

## 7. Conclusion

The durable-streams protocol and reference implementations provide a solid foundation for append-only streaming, but **do not include epoch tracking or log compaction**. The protocol anticipates these features (via `410 Gone` and retention semantics) but leaves implementation to consumers.

For Remy's outbox with epoch-based compaction, we need to build:

1. **Epoch versioning** in our outbox schema
2. **Snapshot generation** and storage
3. **Compaction logic** to remove old events
4. **410 Gone handling** for stale offset recovery
5. **Reset control messages** for client coordination
6. **Client-side epoch awareness** and automatic recovery

The good news: The State Protocol's `reset` control message and StreamDB's `truncate()` handling give us the client-side primitives we need. We just need to build the server-side compaction machinery and offset validation.

---

## References

- [Durable Streams Protocol Spec](https://github.com/durable-streams/durable-streams/blob/main/PROTOCOL.md)
- [State Protocol Spec](https://github.com/durable-streams/durable-streams/blob/main/packages/state/STATE-PROTOCOL.md)
- [@durable-streams/server source](https://github.com/durable-streams/durable-streams/tree/main/packages/server/src)
- [@durable-streams/client source](https://github.com/durable-streams/durable-streams/tree/main/packages/client/src)
- [@durable-streams/state source](https://github.com/durable-streams/durable-streams/tree/main/packages/state/src)
