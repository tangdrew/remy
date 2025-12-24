/**
 * Durable Streams wrapper for LiveStore event storage
 *
 * Handles append/read operations with SyncEvent encoding.
 * Uses direct HTTP calls to work with any Durable Streams-compatible server.
 */

import { encodeSyncEvent } from '../codec.ts'
import type { SyncEvent } from '../types.ts'

/**
 * Configuration for Durable Streams client
 */
export interface StoreConfig {
  /** Durable Streams API endpoint */
  endpoint: string
  /** API token for authentication (optional for dev) */
  token?: string
}

/**
 * Store manages persistence of SyncEvents to Durable Streams
 * Uses direct HTTP calls instead of @durable-streams/client for compatibility
 */
export class Store {
  private config: StoreConfig

  constructor(config: StoreConfig) {
    this.config = config
  }

  /**
   * Build URL for a stream operation
   */
  private streamUrl(logId: string, query?: string): string {
    const base = this.config.endpoint.replace(/\/$/, '')
    const url = `${base}/v1/stream/${logId}`
    return query ? `${url}?${query}` : url
  }

  /**
   * Common headers for requests
   */
  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (this.config.token) {
      headers.Authorization = `Bearer ${this.config.token}`
    }
    return headers
  }

  /**
   * Append a batch of SyncEvents to a log
   * Returns the Durable Streams offset of the last appended event
   */
  async append(logId: string, events: SyncEvent[]): Promise<string> {
    if (events.length === 0) {
      return ''
    }

    // Encode all events to JSON
    const encoded = events.map((event) => encodeSyncEvent(event))

    const response = await fetch(this.streamUrl(logId), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(encoded),
    })

    if (!response.ok) {
      const text = await response.text()
      throw new Error(`Failed to append to stream: ${response.status} ${text}`)
    }

    // Get the next offset from response header
    const nextOffset = response.headers.get('Stream-Next-Offset') || ''
    return nextOffset
  }

  /**
   * Read events from a log starting at an offset
   *
   * @param logId - Log to read from
   * @param offset - Durable Streams offset to start from (undefined = from beginning)
   * @param limit - Maximum number of events to read (not used in basic implementation)
   * @returns Array of events and metadata
   */
  async read(
    logId: string,
    offset?: string,
    _limit?: number
  ): Promise<{ events: SyncEvent[]; lastOffset: string | null; hasMore: boolean }> {
    try {
      const query = offset ? `offset=${encodeURIComponent(offset)}` : ''
      const response = await fetch(this.streamUrl(logId, query), {
        method: 'GET',
        headers: {
          ...this.headers(),
          Accept: 'application/json',
        },
      })

      if (response.status === 404) {
        // Stream doesn't exist yet - return empty
        return { events: [], lastOffset: null, hasMore: false }
      }

      if (!response.ok) {
        const text = await response.text()
        console.error(`[sync-store] Read failed: ${response.status} ${text}`)
        return { events: [], lastOffset: null, hasMore: false }
      }

      const data = await response.json()
      const nextOffset = response.headers.get('Stream-Next-Offset')
      const upToDate = response.headers.get('Stream-Up-To-Date') === 'true'

      // Data is an array of raw events from Durable Streams
      const events: SyncEvent[] = []
      const { decodeSyncEvent } = await import('../codec.ts')

      if (Array.isArray(data)) {
        for (const item of data) {
          try {
            const event = decodeSyncEvent(item)
            events.push(event)
          } catch (e) {
            console.warn('[sync-store] Failed to decode event:', e)
          }
        }
      }

      return {
        events,
        lastOffset: nextOffset || null,
        hasMore: !upToDate,
      }
    } catch (error) {
      console.error(`[sync-store] Error reading from Durable Streams:`, error)
      return { events: [], lastOffset: null, hasMore: false }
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
    try {
      const query = offset ? `offset=${encodeURIComponent(offset)}&live=sse` : 'live=sse'
      const response = await fetch(this.streamUrl(logId, query), {
        method: 'GET',
        headers: {
          ...this.headers(),
          Accept: 'text/event-stream',
        },
      })

      if (!response.ok || !response.body) {
        console.error(`[sync-store] SSE connection failed: ${response.status}`)
        return new ReadableStream({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(
                'event: error\ndata: {"message":"SSE connection failed"}\n\n'
              )
            )
            controller.close()
          },
        })
      }

      return response.body
    } catch (error) {
      console.error(`[sync-store] Error creating SSE stream:`, error)
      return new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              'event: error\ndata: {"message":"Durable Streams unavailable"}\n\n'
            )
          )
          controller.close()
        },
      })
    }
  }

  /**
   * Ensure stream exists (creates if needed)
   */
  async ensureStream(logId: string): Promise<void> {
    try {
      const response = await fetch(this.streamUrl(logId), {
        method: 'PUT',
        headers: this.headers(),
      })

      if (!response.ok && response.status !== 201) {
        console.warn(`[sync-store] Failed to create stream ${logId}: ${response.status}`)
      }
    } catch (error) {
      console.warn(`[sync-store] Error ensuring stream exists:`, error)
    }
  }
}
