/**
 * Snapshot Generation Service
 *
 * DEPRECATED: This module is disabled after Zero Sync migration.
 * Snapshots are now handled by Zero Sync (Postgres + zero-cache).
 *
 * This file provides stub implementations for backward compatibility.
 */

import type { HubDatabase } from '../db/drizzle-client'

// ============================================================================
// Types
// ============================================================================

/**
 * Snapshot event structure
 */
export interface SnapshotEvent {
  type: string
  key: string
  value: Record<string, unknown>
  headers: {
    operation: 'upsert'
    snapshot?: boolean
  }
}

/**
 * Snapshot metadata returned after generation and publication
 */
export interface SnapshotMetadata {
  streamName: string
  epoch: number
  timestamp: string
  eventCount: number
  firstOutboxId: number
  lastOutboxId: number
  snapshotOffset: string
}

// ============================================================================
// Snapshot Generation (DEPRECATED)
// ============================================================================

/**
 * Generate a snapshot of current database state
 *
 * DEPRECATED: Returns empty array. Snapshots are handled by Zero Sync.
 */
export async function generateSnapshot(
  _db: HubDatabase,
  _streamName: string
): Promise<SnapshotEvent[]> {
  console.warn('[snapshot] generateSnapshot is DEPRECATED - Zero Sync handles state sync')
  return []
}

/**
 * Publish snapshot to outbox and get metadata
 *
 * DEPRECATED: Throws error. Snapshots are handled by Zero Sync.
 */
export async function publishSnapshot(
  _db: HubDatabase,
  _streamName: string,
  _epoch: number
): Promise<SnapshotMetadata> {
  throw new Error('publishSnapshot is DEPRECATED - Zero Sync handles state sync')
}

/**
 * Wait for outbox row to be published and return its offset
 *
 * DEPRECATED: Returns immediately. No outbox publication occurs.
 */
export async function waitForPublication(
  _db: HubDatabase,
  _outboxId: number,
  _timeoutMs = 30000
): Promise<string> {
  console.warn('[snapshot] waitForPublication is DEPRECATED - no outbox publication')
  return '0'
}
