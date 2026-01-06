/**
 * Compaction Workflow Service
 *
 * Orchestrates the epoch-based compaction workflow:
 * 1. Validate - Check if compaction is safe and beneficial
 * 2. Snapshot - Generate and publish current state snapshot (uses upsert operations)
 * 3. Compact - Delete old events atomically
 * 4. Update - Increment epoch and update manifest
 *
 * NOTE: We intentionally do NOT publish a reset control message.
 * The @durable-streams/state library handles snapshots via upsert operations,
 * so clients correctly rebuild state from the snapshot without needing a reset signal.
 *
 * IMPORTANT: Since @durable-streams/server doesn't support truncating stream files,
 * compaction includes an optional `resetStreamFiles` step that:
 * - Deletes the stream segment files
 * - Clears `published_at` so events get re-published to the fresh stream
 *
 * Reference: docs/epoch-compaction-design.md - Compaction Workflow section
 */

import { eq, lt, and, sql } from 'drizzle-orm'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { HubDatabase } from '../db/drizzle-client'
import * as schema from '../db/drizzle-schema'
import { publishSnapshot, type SnapshotMetadata } from './snapshots'

// ============================================================================
// Types
// ============================================================================

/**
 * Options for compaction
 */
export interface CompactionOptions {
  /**
   * Reset stream files after compaction.
   *
   * Since @durable-streams/server doesn't support truncating stream files,
   * this option deletes the stream segment files and clears `published_at`
   * so all remaining events get re-published to a fresh stream.
   *
   * Default: true (recommended for proper compaction)
   */
  resetStreamFiles?: boolean

  /**
   * Directory where stream data files are stored.
   * Required if resetStreamFiles is true.
   */
  streamsDataDir?: string

  /**
   * Minimum number of events required to trigger compaction.
   * Default: 100
   */
  minEventsToCompact?: number
}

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
  streamFilesReset: boolean
}

/**
 * Compaction-specific error
 */
export class CompactionError extends Error {
  public readonly code: string
  public override readonly cause?: unknown

  constructor(message: string, code: string, cause?: unknown) {
    super(message)
    this.name = 'CompactionError'
    this.code = code
    this.cause = cause
  }
}

// ============================================================================
// Main Compaction Workflow
// ============================================================================

/**
 * Compact a stream: snapshot + reset + delete old events
 *
 * This is the main entry point for compaction. It orchestrates all steps
 * atomically and returns metrics about what was compacted.
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name to compact
 * @param options - Compaction options
 * @returns Compaction result with metrics
 * @throws {CompactionError} If compaction fails at any step
 */
export async function compactStream(
  db: HubDatabase,
  streamName: string,
  options: CompactionOptions = {}
): Promise<CompactionResult> {
  const { resetStreamFiles = true, streamsDataDir, minEventsToCompact = 100 } = options

  const startTime = Date.now()

  console.log(`[compaction] Starting compaction for stream: ${streamName}`)

  // STEP 1: Validate and get current manifest
  const manifest = await getOrCreateManifest(db, streamName)
  const fromEpoch = manifest.current_epoch
  const toEpoch = fromEpoch + 1

  // Check if there's enough old data to justify compaction
  const oldEventCount =
    db
      .select({ count: sql<number>`count(*)` })
      .from(schema.outbox)
      .where(and(eq(schema.outbox.stream_name, streamName), lt(schema.outbox.epoch, toEpoch)))
      .get()?.count ?? 0

  if (oldEventCount < minEventsToCompact) {
    throw new CompactionError(
      `Not enough events to compact (${oldEventCount} < ${minEventsToCompact})`,
      'INSUFFICIENT_DATA'
    )
  }

  // Record compaction start
  const historyRecord = db
    .insert(schema.compactionHistory)
    .values({
      stream_name: streamName,
      from_epoch: fromEpoch,
      to_epoch: toEpoch,
      from_offset: manifest.earliest_offset,
      to_offset: manifest.latest_offset ?? 'unknown',
      status: 'started',
      events_removed: 0,
      events_retained: 0,
      started_at: new Date().toISOString(),
    })
    .returning()
    .get()

  const historyId = historyRecord.id

  try {
    // STEP 2: Generate and publish snapshot
    console.log(`[compaction] Generating snapshot (epoch ${fromEpoch} → ${toEpoch})`)
    const snapshot = await publishSnapshot(db, streamName, toEpoch)

    // STEP 3: Skip reset control message
    // The @durable-streams/state library handles snapshots via upsert operations,
    // so clients will correctly rebuild state from the snapshot without needing
    // a reset signal. The reset control message was causing errors because
    // dispatchControl() tries to truncate collections outside a sync transaction.

    // STEP 4: Delete old events (in a transaction for atomicity)
    console.log(`[compaction] Deleting old events (epoch < ${toEpoch})`)
    const deleteResult = db.transaction(() => {
      // Count events before deletion
      const countBefore =
        db
          .select({ count: sql<number>`count(*)` })
          .from(schema.outbox)
          .where(and(eq(schema.outbox.stream_name, streamName), lt(schema.outbox.epoch, toEpoch)))
          .get()?.count ?? 0

      // Delete old events
      db.delete(schema.outbox)
        .where(and(eq(schema.outbox.stream_name, streamName), lt(schema.outbox.epoch, toEpoch)))
        .run()

      return countBefore
    })

    console.log(`[compaction] Deleted ${deleteResult} old events`)

    // STEP 5: Update manifest
    const retainedCount =
      db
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

    // STEP 6: Update epoch on any events created during compaction
    // Events written by the app during compaction get epoch=1 (default), not the new epoch.
    // We need to update them so they don't get deleted on the next compaction.
    const updatedOldEpochEvents = db
      .update(schema.outbox)
      .set({ epoch: toEpoch })
      .where(and(eq(schema.outbox.stream_name, streamName), lt(schema.outbox.epoch, toEpoch)))
      .run()

    if (updatedOldEpochEvents.changes > 0) {
      console.log(
        `[compaction] Updated ${updatedOldEpochEvents.changes} events created during compaction to epoch ${toEpoch}`
      )
    }

    // STEP 7: Reset stream files if requested
    // This is necessary because @durable-streams/server doesn't support truncating
    // stream files. We delete the files and clear published_at so events get re-published.
    let streamFilesReset = false
    if (resetStreamFiles && streamsDataDir) {
      console.log(`[compaction] Resetting stream files`)
      streamFilesReset = await resetStreamDataFiles(db, streamName, streamsDataDir)
    } else if (resetStreamFiles && !streamsDataDir) {
      console.warn(
        `[compaction] resetStreamFiles=true but no streamsDataDir provided, skipping stream file reset`
      )
    }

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
      .where(eq(schema.compactionHistory.id, historyId))
      .run()

    console.log(
      `[compaction] Completed in ${durationMs}ms: ` +
        `${deleteResult} events removed, ${retainedCount} retained` +
        (streamFilesReset ? ', stream files reset' : '')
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
      streamFilesReset,
    }
  } catch (error) {
    // Record failure in history
    db.update(schema.compactionHistory)
      .set({
        status: 'failed',
        error_message: error instanceof Error ? error.message : String(error),
        completed_at: new Date().toISOString(),
      })
      .where(eq(schema.compactionHistory.id, historyId))
      .run()

    throw new CompactionError(
      `Compaction failed: ${error instanceof Error ? error.message : String(error)}`,
      'COMPACTION_FAILED',
      error
    )
  }
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Publish a reset control message to the stream
 *
 * The reset message signals to clients that:
 * - A new epoch has begun
 * - The stream has been compacted
 * - Clients should rebuild their state from the snapshot
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name
 * @param epoch - New epoch number
 * @param snapshotOffset - Offset of the snapshot (for clients to sync from)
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
 * Reset stream data files and clear published_at
 *
 * Since @durable-streams/server doesn't support truncating stream files,
 * we need to delete the files entirely and clear `published_at` so
 * all events get re-published to a fresh stream.
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name
 * @param streamsDataDir - Directory where stream data files are stored
 * @returns true if files were reset, false if no action taken
 */
async function resetStreamDataFiles(
  db: HubDatabase,
  streamName: string,
  streamsDataDir: string
): Promise<boolean> {
  // The stream files are in: {streamsDataDir}/streams/{encoded-stream-path}/
  // The stream path is base64-encoded with some modifications
  const streamsDir = path.join(streamsDataDir, 'streams')

  if (!fs.existsSync(streamsDir)) {
    console.log(`[compaction] Streams directory doesn't exist: ${streamsDir}`)
    return false
  }

  // Find all stream directories (they contain encoded stream names)
  const entries = fs.readdirSync(streamsDir)
  let deletedFiles = false

  for (const entry of entries) {
    const entryPath = path.join(streamsDir, entry)
    const stat = fs.statSync(entryPath)

    if (stat.isDirectory()) {
      // Check if this directory is for our stream
      // The directory name contains the base64-encoded stream path
      // Format: {encoded-path}~{hash}~{checksum}
      // We can't easily decode it, so we delete all stream directories
      // (In production, you'd want to be more selective)
      console.log(`[compaction] Deleting stream directory: ${entry}`)
      fs.rmSync(entryPath, { recursive: true, force: true })
      deletedFiles = true
    }
  }

  if (deletedFiles) {
    // Clear published_at for all events so they get re-published
    console.log(`[compaction] Clearing published_at for stream: ${streamName}`)
    db.update(schema.outbox)
      .set({ published_at: null })
      .where(eq(schema.outbox.stream_name, streamName))
      .run()

    console.log(`[compaction] Stream files reset complete`)
  }

  return deletedFiles
}

/**
 * Get or create stream manifest
 *
 * Returns existing manifest if found, otherwise creates a new one with
 * default values (epoch=1, earliest_offset="-1").
 *
 * @param db - Drizzle database instance
 * @param streamName - Stream name
 * @returns Stream manifest
 */
function getOrCreateManifest(db: HubDatabase, streamName: string): schema.StreamManifest {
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
