/**
 * Outbox Publisher Service
 *
 * DEPRECATED: This module is disabled after Zero Sync migration.
 * The outbox pattern has been replaced by Zero Sync (Postgres + zero-cache).
 *
 * This file provides stub implementations to maintain API compatibility
 * during the transition period.
 */

import type { HubDatabase } from '../db/drizzle-client'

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
 * Stream manifest type (for backward compatibility)
 */
export interface StreamManifest {
  stream_name: string
  current_epoch: number
  earliest_offset: string
  latest_offset: string
}

/**
 * Get stream manifest from database
 *
 * DEPRECATED: Returns null as stream manifests are no longer used.
 */
export function getStreamManifest(_db: HubDatabase, _streamName: string): StreamManifest | null {
  console.warn(
    '[publisher] getStreamManifest is DEPRECATED - Zero Sync does not use stream manifests'
  )
  return null
}

/**
 * Validate that requested offset is within valid range
 *
 * DEPRECATED: Returns null (valid) as offset validation is no longer needed.
 */
export function validateOffset(
  _requestedOffset: string,
  _manifest: StreamManifest
): Offset410Response | null {
  console.warn('[publisher] validateOffset is DEPRECATED')
  return null
}

/**
 * OutboxPublisher - DEPRECATED stub
 *
 * The outbox pattern has been replaced by Zero Sync.
 * This class is a no-op stub for backward compatibility.
 */
export class OutboxPublisher {
  constructor(_db: HubDatabase, _streamUrl: string, _options: OutboxPublisherOptions = {}) {
    console.warn(
      '[publisher] OutboxPublisher is DEPRECATED - Zero Sync replaces the outbox pattern'
    )
  }

  /**
   * Start the publisher polling loop
   *
   * DEPRECATED: No-op stub.
   */
  async start(): Promise<void> {
    console.warn('[publisher] OutboxPublisher.start() is a no-op - outbox pattern is deprecated')
  }

  /**
   * Stop the publisher polling loop
   *
   * DEPRECATED: No-op stub.
   */
  stop(): void {
    // No-op
  }

  /**
   * Publish a batch of unpublished events
   *
   * DEPRECATED: Returns 0 as no publishing occurs.
   */
  async publishBatch(): Promise<number> {
    return 0
  }
}
