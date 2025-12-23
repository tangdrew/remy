/**
 * Durable Streams wrapper for LiveStore event storage
 *
 * Handles append/read operations with SyncEvent encoding
 *
 * NOTE: @durable-streams/client is a peer dependency and must be installed
 * separately when using the server module.
 */

import { encodeSyncEvent } from '../codec.ts'
import type { SyncEvent } from '../types.ts'

/**
 * Configuration for Durable Streams client
 */
export interface StoreConfig {
  /** Durable Streams API endpoint */
  endpoint: string
  /** API token for authentication */
  token: string
}

// Type alias for DurableStream since it's a peer dep
// biome-ignore lint/suspicious/noExplicitAny: Peer dep type
type DurableStreamHandle = any

/**
 * Store manages persistence of SyncEvents to Durable Streams
 */
export class Store {
  private config: StoreConfig
  /** Cache of stream handles by logId */
  private streams: Map<string, DurableStreamHandle> = new Map()

  constructor(config: StoreConfig) {
    this.config = config
  }

  /**
   * Get or create a stream handle for a log
   */
  private async getStream(logId: string): Promise<DurableStreamHandle> {
    // Check cache first
    let stream = this.streams.get(logId)
    if (stream) {
      return stream
    }

    // Import DurableStream class dynamically (peer dependency)
    const { DurableStream } = await import('@durable-streams/client')

    // Create new stream handle
    stream = new DurableStream({
      endpoint: this.config.endpoint,
      token: this.config.token,
      streamId: logId,
      contentType: 'application/json',
    })

    this.streams.set(logId, stream)
    return stream
  }

  /**
   * Append a batch of SyncEvents to a log
   * Returns the Durable Streams offset of the last appended event
   */
  async append(logId: string, events: SyncEvent[]): Promise<string> {
    const stream = await this.getStream(logId)

    // Append events sequentially, tracking last offset
    let lastOffset = ''
    for (const event of events) {
      const encoded = encodeSyncEvent(event)
      const result = await stream.append(encoded)
      lastOffset = result.offset
    }

    return lastOffset
  }

  /**
   * Read events from a log starting at an offset
   *
   * @param logId - Log to read from
   * @param offset - Durable Streams offset to start from (undefined = from beginning)
   * @param limit - Maximum number of events to read
   * @returns Array of events and metadata
   */
  async read(
    logId: string,
    offset?: string,
    limit?: number
  ): Promise<{ events: SyncEvent[]; lastOffset: string | null; hasMore: boolean }> {
    const stream = await this.getStream(logId)

    // Read from stream
    const result = await stream.read({
      offset,
      limit,
    })

    const events: SyncEvent[] = []
    let lastOffset: string | null = null

    for (const record of result.records) {
      // Decode the event
      const { decodeSyncEvent } = await import('../codec.ts')
      const event = decodeSyncEvent(record.data)
      events.push(event)
      lastOffset = record.offset
    }

    return {
      events,
      lastOffset,
      hasMore: result.hasMore ?? false,
    }
  }

  /**
   * Create a live SSE stream for a log
   *
   * @param logId - Log to stream from
   * @param offset - Durable Streams offset to start from (undefined = from current position)
   * @returns ReadableStream for SSE
   */
  async streamSSE(logId: string, offset?: string): Promise<ReadableStream> {
    const stream = await this.getStream(logId)

    // Create live stream from Durable Streams
    const dsStream = await stream.stream({
      offset,
      live: 'sse',
    })

    return dsStream
  }

  /**
   * Clear cache (for testing)
   */
  reset(): void {
    this.streams.clear()
  }
}
