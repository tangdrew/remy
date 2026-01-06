/**
 * Outbox Publisher Service
 *
 * Reads unpublished events from the outbox table and publishes them to Durable Streams.
 * Implements the transactional outbox pattern for reliable event publication.
 *
 * Flow:
 * 1. Business logic writes to business tables + outbox in same transaction
 * 2. Publisher reads unpublished outbox rows and appends to stream
 * 3. Published rows are marked with published_at timestamp
 */

import { DurableStream } from '@durable-streams/client'
import { asc, eq, isNull } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client'
import { outbox, streamManifest, type StreamManifest } from '../db/drizzle-schema'

export interface OutboxPublisherOptions {
  /** Polling interval in milliseconds (default: 100ms) */
  pollIntervalMs?: number
  /** Batch size for publishing (default: 100) */
  batchSize?: number
}

/**
 * Response payload for HTTP 410 Gone when offset is too old
 */
export interface Offset410Response {
  error: string
  code: 'OFFSET_TOO_OLD'
  streamName: string
  requestedOffset: string
  earliestOffset: string
  currentEpoch: number
  message: string
}

/**
 * Get stream manifest from database
 *
 * @param db - Database instance
 * @param streamName - Name of the stream
 * @returns StreamManifest or null if not found
 */
export function getStreamManifest(db: HubDatabase, streamName: string): StreamManifest | null {
  const manifest = db
    .select()
    .from(streamManifest)
    .where(eq(streamManifest.stream_name, streamName))
    .get()

  return manifest ?? null
}

/**
 * Validate that requested offset is within valid range
 *
 * @param requestedOffset - Offset requested by client
 * @param manifest - Stream manifest with offset boundaries
 * @returns null if valid, or Offset410Response if stale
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
  const offsetId = Number.parseInt(requestedOffset, 10)
  const earliestId = Number.parseInt(manifest.earliest_offset, 10)

  if (Number.isNaN(offsetId)) {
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
        "Stream was compacted. Resume from 'earliestOffset' or use offset=-1 " +
        'to restart from beginning.',
    }
  }

  return null
}

/**
 * OutboxPublisher - publishes events from outbox table to Durable Streams
 *
 * Simple interface:
 * - start() - begin polling loop
 * - stop() - halt polling
 * - publishBatch() - manual batch publish (useful for testing)
 */
export class OutboxPublisher {
  private db: HubDatabase
  private streamUrl: string
  private streamHandle: Awaited<ReturnType<typeof DurableStream.create>> | null = null
  private running = false
  private pollInterval: number
  private batchSize: number
  private pollTimer: Timer | null = null

  constructor(db: HubDatabase, streamUrl: string, options: OutboxPublisherOptions = {}) {
    this.db = db
    this.streamUrl = streamUrl
    this.pollInterval = options.pollIntervalMs ?? 100
    this.batchSize = options.batchSize ?? 100
  }

  /**
   * Start the publisher polling loop
   *
   * Creates or opens the stream and begins polling for unpublished events.
   */
  async start(): Promise<void> {
    if (this.running) {
      console.warn('[publisher] Already running')
      return
    }

    // Create or open the stream
    try {
      this.streamHandle = await DurableStream.create({
        url: this.streamUrl,
        contentType: 'application/json',
      })
    } catch (error) {
      console.error('[publisher] Failed to create/open stream:', error)
      throw error
    }

    this.running = true
    console.log('[publisher] Started, polling every', this.pollInterval, 'ms')

    // Start polling loop
    this.poll()
  }

  /**
   * Stop the publisher polling loop
   */
  stop(): void {
    this.running = false
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
    console.log('[publisher] Stopped')
  }

  /**
   * Internal polling loop
   */
  private poll(): void {
    if (!this.running) return

    // Use setImmediate-style scheduling for non-blocking polling
    this.pollTimer = setTimeout(async () => {
      try {
        await this.publishBatch()
      } catch (error) {
        console.error('[publisher] Error publishing batch:', error)
      }

      // Schedule next poll if still running
      if (this.running) {
        this.poll()
      }
    }, this.pollInterval)
  }

  /**
   * Publish a batch of unpublished events
   *
   * Reads up to batchSize unpublished events from the outbox,
   * appends them to the stream, and marks them as published.
   *
   * @returns Number of events published
   */
  async publishBatch(): Promise<number> {
    if (!this.streamHandle) {
      throw new Error('Publisher not started')
    }

    // Get unpublished outbox rows
    const unpublished = this.db
      .select()
      .from(outbox)
      .where(isNull(outbox.published_at))
      .orderBy(asc(outbox.id))
      .limit(this.batchSize)
      .all()

    if (unpublished.length === 0) {
      return 0
    }

    const now = new Date().toISOString()

    // Append each event to the stream and mark as published
    for (const row of unpublished) {
      // Parse the event JSON
      const event = JSON.parse(row.event_json)

      // Append to stream
      await this.streamHandle.append(event)

      // Mark as published
      this.db.update(outbox).set({ published_at: now }).where(eq(outbox.id, row.id)).run()
    }

    console.log(`[publisher] Published ${unpublished.length} events`)
    return unpublished.length
  }
}
