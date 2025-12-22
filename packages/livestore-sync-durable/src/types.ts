/**
 * Core types for LiveStore-DurableStreams sync layer
 *
 * Key design:
 * - seqNum: stored in event payload (LiveStore's source of truth)
 * - dsOffset: stored in SyncMetadata (for Durable Streams resumption)
 */

import { Schema } from 'effect'

/**
 * Durable Streams sync metadata for resumption
 */
export class DurableSyncMetadata extends Schema.Class<DurableSyncMetadata>('DurableSyncMetadata')({
  /** Durable Streams offset for resumption (e.g., "1234567890123-0") */
  offset: Schema.String,
}) {}

/**
 * LiveStore event structure
 */
export class LiveStoreEvent extends Schema.Class<LiveStoreEvent>('LiveStoreEvent')({
  /** LiveStore sequence number (source of truth for ordering) */
  seqNum: Schema.Number,
  /** Parent sequence number for causal ordering */
  parentSeqNum: Schema.NullOr(Schema.Number),
  /** Event name (e.g., "tasks.toggle") */
  name: Schema.String,
  /** Event arguments/payload */
  args: Schema.Unknown,
  /** Client ID that generated the event */
  clientId: Schema.String,
}) {}

/**
 * Sync event wrapper stored in Durable Streams
 */
export class SyncEvent extends Schema.Class<SyncEvent>('SyncEvent')({
  /** Event type identifier */
  type: Schema.Literal('livestore.event.v1'),
  /** Log ID this event belongs to */
  logId: Schema.String,
  /** The LiveStore event (contains seqNum in payload) */
  event: LiveStoreEvent,
}) {}

/**
 * Error: Sequence number conflict
 */
export class SeqNumConflict extends Schema.TaggedError<SeqNumConflict>()('SeqNumConflict', {
  expected: Schema.Number,
  received: Schema.Number,
  logId: Schema.String,
}) {}

/**
 * Error: Invalid payload
 */
export class InvalidPayload extends Schema.TaggedError<InvalidPayload>()('InvalidPayload', {
  reason: Schema.String,
  payload: Schema.Unknown,
}) {}

/**
 * Error: Connection lost
 */
export class ConnectionLost extends Schema.TaggedError<ConnectionLost>()('ConnectionLost', {
  logId: Schema.String,
  lastOffset: Schema.NullOr(Schema.String),
}) {}

/**
 * Union of all sync errors
 */
export const SyncError = Schema.Union(SeqNumConflict, InvalidPayload, ConnectionLost)
export type SyncError = Schema.Schema.Type<typeof SyncError>
