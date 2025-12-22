/**
 * HTTP protocol definitions for LiveStore-DurableStreams sync
 */

import { Schema } from 'effect'
import { DurableSyncMetadata, LiveStoreEvent, SyncEvent } from './types.ts'

/**
 * API endpoint paths
 */
export const ENDPOINTS = {
  /** Push events to a log */
  push: (logId: string) => `/v1/livestore/${logId}/push`,
  /** Pull events in batch mode */
  pull: (logId: string) => `/v1/livestore/${logId}/pull`,
  /** Pull events in live mode (SSE) */
  pullLive: (logId: string) => `/v1/livestore/${logId}/pull/live`,
  /** Health check ping */
  ping: (logId: string) => `/v1/livestore/${logId}/ping`,
} as const

/**
 * SSE event names
 */
export const SSE_EVENTS = {
  /** New event available */
  message: 'message',
  /** Connection established */
  connected: 'connected',
  /** Error occurred */
  error: 'error',
  /** Keep-alive ping */
  ping: 'ping',
} as const

/**
 * Push request: send one or more events to the log
 */
export class PushRequest extends Schema.Class<PushRequest>('PushRequest')({
  /** Log ID to push to */
  logId: Schema.String,
  /** Events to push */
  events: Schema.Array(LiveStoreEvent),
}) {}

/**
 * Push response: confirmation with updated metadata
 */
export class PushResponse extends Schema.Class<PushResponse>('PushResponse')({
  /** Success flag */
  success: Schema.Boolean,
  /** Number of events pushed */
  count: Schema.Number,
  /** Updated sync metadata */
  metadata: DurableSyncMetadata,
}) {}

/**
 * Pull request: retrieve events from a specific offset
 */
export class PullRequest extends Schema.Class<PullRequest>('PullRequest')({
  /** Log ID to pull from */
  logId: Schema.String,
  /** Optional: resume from this Durable Streams offset */
  fromOffset: Schema.optional(Schema.String),
  /** Optional: maximum number of events to retrieve */
  limit: Schema.optional(Schema.Number),
}) {}

/**
 * Pull response: batch of events
 */
export class PullResponse extends Schema.Class<PullResponse>('PullResponse')({
  /** Events retrieved */
  events: Schema.Array(SyncEvent),
  /** Sync metadata for resumption */
  metadata: DurableSyncMetadata,
  /** Whether more events are available */
  hasMore: Schema.Boolean,
}) {}

/**
 * Ping request: health check
 */
export class PingRequest extends Schema.Class<PingRequest>('PingRequest')({
  /** Log ID to ping */
  logId: Schema.String,
}) {}

/**
 * Ping response: status
 */
export class PingResponse extends Schema.Class<PingResponse>('PingResponse')({
  /** Success flag */
  ok: Schema.Boolean,
  /** Server timestamp */
  timestamp: Schema.Number,
}) {}

/**
 * Error response shape
 */
export class ErrorResponse extends Schema.Class<ErrorResponse>('ErrorResponse')({
  /** Error type */
  error: Schema.String,
  /** Human-readable message */
  message: Schema.String,
  /** Optional: additional error details */
  details: Schema.optional(Schema.Unknown),
}) {}
