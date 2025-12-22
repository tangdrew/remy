/**
 * JSON encoding/decoding for SSE message boundaries and payload serialization
 */

import { Schema } from 'effect'
import { LiveStoreEvent, SyncEvent } from './types.ts'

/**
 * Encode a SyncEvent to JSON string for Durable Streams storage
 */
export const encodeSyncEvent = Schema.encodeSync(SyncEvent)

/**
 * Decode a SyncEvent from JSON
 */
export const decodeSyncEvent = Schema.decodeSync(SyncEvent)

/**
 * Encode a LiveStoreEvent to JSON string
 */
export const encodeLiveStoreEvent = Schema.encodeSync(LiveStoreEvent)

/**
 * Decode a LiveStoreEvent from JSON
 */
export const decodeLiveStoreEvent = Schema.decodeSync(LiveStoreEvent)

/**
 * SSE message formatter for Server-Sent Events
 */
export function formatSSEMessage(event: SyncEvent): string {
  const data = JSON.stringify(encodeSyncEvent(event))
  return `event: message\ndata: ${data}\n\n`
}

/**
 * Parse SSE message from raw text
 * Handles "data: " prefix and extracts JSON payload
 */
export function parseSSEMessage(raw: string): SyncEvent {
  const lines = raw.split('\n')
  let dataLine: string | undefined

  for (const line of lines) {
    if (line.startsWith('data: ')) {
      dataLine = line.substring(6)
      break
    }
  }

  if (!dataLine) {
    throw new Error('Invalid SSE message: no data line found')
  }

  const parsed = JSON.parse(dataLine)
  return decodeSyncEvent(parsed)
}

/**
 * Batch encode multiple events for efficient transmission
 */
export function encodeBatch(events: SyncEvent[]): string {
  return JSON.stringify(events.map((e) => encodeSyncEvent(e)))
}

/**
 * Batch decode multiple events
 */
export function decodeBatch(json: string): SyncEvent[] {
  const parsed = JSON.parse(json)
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid batch: expected array')
  }
  return parsed.map((e) => decodeSyncEvent(e))
}
