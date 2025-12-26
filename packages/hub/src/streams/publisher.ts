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
import { outbox } from '../db/drizzle-schema'

export interface OutboxPublisherOptions {
  /** Polling interval in milliseconds (default: 100ms) */
  pollIntervalMs?: number
  /** Batch size for publishing (default: 100) */
  batchSize?: number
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
