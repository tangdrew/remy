/**
 * Retention policies and compaction decision logic
 *
 * DEPRECATED: This module is disabled after Zero Sync migration.
 * Stream retention is now handled by Postgres and zero-cache.
 *
 * This file provides stub implementations for backward compatibility.
 */

/**
 * Stream manifest type (for backward compatibility)
 */
export interface StreamManifest {
  stream_name: string
  current_epoch: number
  earliest_offset: string
  latest_offset: string
  total_events_published: number
  total_events_compacted: number
  created_at?: string
  last_compacted_at?: string
  retention_policy?: string
}

/**
 * Retention policy configuration
 *
 * Defines thresholds and constraints for when compaction should occur.
 */
export interface RetentionPolicy {
  /** Maximum age in milliseconds before compaction */
  maxAgeMs?: number

  /** Maximum number of events before compaction */
  maxEvents?: number

  /** Minimum epochs to retain (never compact if epoch < this) */
  minEpochs?: number

  /** Minimum time between compactions (ms) */
  minCompactionIntervalMs?: number
}

/**
 * Default retention policy
 *
 * Conservative settings: 7 days retention, 10k events, minimum 1 day between compactions
 */
export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  maxAgeMs: 7 * 24 * 60 * 60 * 1000, // 7 days
  maxEvents: 10_000,
  minEpochs: 2,
  minCompactionIntervalMs: 24 * 60 * 60 * 1000, // 1 day
}

/**
 * Conservative retention policy
 *
 * Long retention (30 days), high event threshold (100k), infrequent compaction (1 week)
 */
export const CONSERVATIVE_POLICY: RetentionPolicy = {
  maxAgeMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  maxEvents: 100_000,
  minCompactionIntervalMs: 7 * 24 * 60 * 60 * 1000, // 1 week
}

/**
 * Aggressive retention policy
 *
 * Short retention (1 day), low event threshold (10k), frequent compaction (1 hour)
 */
export const AGGRESSIVE_POLICY: RetentionPolicy = {
  maxAgeMs: 24 * 60 * 60 * 1000, // 1 day
  maxEvents: 10_000,
  minCompactionIntervalMs: 60 * 60 * 1000, // 1 hour
}

/**
 * Development retention policy
 *
 * Very low threshold (100 events), no cooldown - for testing compaction
 */
export const DEV_POLICY: RetentionPolicy = {
  maxEvents: 100,
  minCompactionIntervalMs: 0, // No cooldown
}

/**
 * Result of shouldCompact evaluation
 */
export interface ShouldCompactResult {
  /** Whether the stream should be compacted */
  should: boolean

  /** Human-readable reason for the decision */
  reason?: string
}

/**
 * Check if a stream should be compacted based on policy
 *
 * DEPRECATED: Always returns { should: false } as compaction is handled by Postgres/zero-cache.
 *
 * @param _manifest - Stream manifest with current state (unused)
 * @param _policy - Retention policy to evaluate (unused)
 * @returns Object with should: false
 */
export function shouldCompact(
  _manifest: StreamManifest,
  _policy: RetentionPolicy = DEFAULT_RETENTION_POLICY
): ShouldCompactResult {
  return {
    should: false,
    reason: 'Stream compaction is deprecated - handled by Postgres/zero-cache',
  }
}
