/**
 * Scheduled function: check all streams and compact if needed
 *
 * NOTE: This function is DEPRECATED and disabled.
 * Stream compaction was part of the SQLite/outbox architecture.
 * With Zero Sync migration, compaction is handled by Postgres and zero-cache.
 *
 * Reference: docs/epoch-compaction-design.md - Scheduled Compaction section
 */

import type { HubDatabase } from '../../db/drizzle-client'

/**
 * Report of compaction run
 */
export interface CompactionReport {
  /** Total number of streams checked */
  streamsChecked: number

  /** Number of streams successfully compacted */
  streamsCompacted: number

  /** Number of streams that failed compaction */
  streamsFailed: number

  /** Total events removed across all compactions */
  totalEventsRemoved: number

  /** Total duration of entire run (ms) */
  totalDurationMs: number

  /** Detailed results for each stream */
  details: Array<{
    streamName: string
    action: 'skipped' | 'would_compact' | 'compacted' | 'failed'
    reason?: string
    eventsRemoved?: number
    durationMs?: number
    error?: string
  }>
}

/**
 * Configuration for compactStreamsFunction
 */
export interface CompactStreamsConfig {
  /** If true, check policies but don't actually compact (default: false) */
  dryRun?: boolean
}

/**
 * Scheduled function: check all streams and compact if needed
 *
 * DEPRECATED: This function is disabled after Zero Sync migration.
 * Stream compaction is now handled by Postgres and zero-cache.
 *
 * @param _db - Database instance (unused)
 * @param _config - Optional configuration (unused)
 * @returns Empty compaction report
 */
export async function compactStreamsFunction(
  _db: HubDatabase,
  _config?: CompactStreamsConfig
): Promise<CompactionReport> {
  console.warn('[scheduler/functions] compactStreamsFunction is DEPRECATED and disabled')
  console.warn('[scheduler/functions] Stream compaction is now handled by Postgres/zero-cache')

  return {
    streamsChecked: 0,
    streamsCompacted: 0,
    streamsFailed: 0,
    totalEventsRemoved: 0,
    totalDurationMs: 0,
    details: [],
  }
}
