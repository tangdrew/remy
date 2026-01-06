/**
 * Retention policies and compaction decision logic
 *
 * This module defines retention policies for stream compaction and implements
 * the shouldCompact function that evaluates whether a stream should be compacted
 * based on policy thresholds.
 */

import type { StreamManifest } from '../db/drizzle-schema'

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
 * Evaluates retention policy constraints in order:
 * 1. minEpochs - Don't compact if minimum epoch not reached
 * 2. minCompactionIntervalMs - Don't compact if we just compacted recently
 * 3. maxEvents - Compact if event count exceeds threshold
 * 4. maxAgeMs - Compact if stream age exceeds threshold
 *
 * Returns early with should=false if constraints not met.
 *
 * @param manifest - Stream manifest with current state
 * @param policy - Retention policy to evaluate (defaults to DEFAULT_RETENTION_POLICY)
 * @returns Object with should boolean and optional reason string
 */
export function shouldCompact(
  manifest: StreamManifest,
  policy: RetentionPolicy = DEFAULT_RETENTION_POLICY
): ShouldCompactResult {
  // Don't compact if minimum epoch not reached
  if (policy.minEpochs && manifest.current_epoch < policy.minEpochs) {
    return { should: false, reason: 'Minimum epochs not reached' }
  }

  // Don't compact if we just compacted recently
  if (policy.minCompactionIntervalMs && manifest.last_compacted_at) {
    const timeSinceCompaction = Date.now() - new Date(manifest.last_compacted_at).getTime()

    if (timeSinceCompaction < policy.minCompactionIntervalMs) {
      return {
        should: false,
        reason: `Compacted ${Math.round(timeSinceCompaction / 1000 / 60)}m ago`,
      }
    }
  }

  // Check event count threshold
  if (policy.maxEvents) {
    const currentEventCount = manifest.total_events_published - manifest.total_events_compacted

    if (currentEventCount >= policy.maxEvents) {
      return {
        should: true,
        reason: `Event count ${currentEventCount} >= ${policy.maxEvents}`,
      }
    }
  }

  // Check age threshold
  if (policy.maxAgeMs && manifest.created_at) {
    const age = Date.now() - new Date(manifest.created_at).getTime()
    if (age >= policy.maxAgeMs) {
      return {
        should: true,
        reason: `Age ${Math.round(age / 1000 / 60 / 60)}h >= ${Math.round(policy.maxAgeMs / 1000 / 60 / 60)}h`,
      }
    }
  }

  return { should: false, reason: 'No policy threshold exceeded' }
}
