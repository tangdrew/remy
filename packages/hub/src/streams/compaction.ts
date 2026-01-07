/**
 * Compaction Workflow Service
 *
 * DEPRECATED: This module is disabled after Zero Sync migration.
 * Compaction is now handled by Postgres and zero-cache.
 *
 * This file provides stub implementations for backward compatibility.
 */

import type { HubDatabase } from '../db/drizzle-client'
import type { SnapshotMetadata } from './snapshots'

// ============================================================================
// Types
// ============================================================================

/**
 * Options for compaction
 */
export interface CompactionOptions {
  resetStreamFiles?: boolean
  streamDataDir?: string
}

/**
 * Compaction result
 */
export interface CompactionResult {
  success: boolean
  streamName: string
  previousEpoch: number
  newEpoch: number
  eventsDeleted: number
  snapshotEventCount: number
  snapshotOffset: string
  durationMs: number
  filesReset: boolean
}

/**
 * Compaction error
 */
export class CompactionError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'CompactionError'
  }
}

// ============================================================================
// Compaction Workflow (DEPRECATED)
// ============================================================================

/**
 * Perform epoch-based compaction of a stream
 *
 * DEPRECATED: Compaction is handled by Postgres/zero-cache.
 * This function now throws an error indicating deprecation.
 *
 * @param _db - Database instance (unused)
 * @param _streamName - Name of the stream (unused)
 * @param _options - Compaction options (unused)
 * @throws CompactionError indicating deprecation
 */
export async function compactStream(
  _db: HubDatabase,
  _streamName: string,
  _options: CompactionOptions = {}
): Promise<CompactionResult> {
  throw new CompactionError(
    'compactStream is DEPRECATED - Zero Sync handles data management via Postgres/zero-cache',
    'DEPRECATED',
    { reason: 'Zero Sync migration' }
  )
}
