/**
 * Scheduled function: check all streams and compact if needed
 *
 * Run this on a schedule (e.g., every hour) to automatically compact
 * streams based on their retention policies.
 *
 * Reference: docs/epoch-compaction-design.md - Scheduled Compaction section
 */

import type { HubDatabase } from '../../db/drizzle-client'
import { compactStream } from '../../streams/compaction'
import { shouldCompact, DEFAULT_RETENTION_POLICY } from '../../streams/retention'
import type { RetentionPolicy } from '../../streams/retention'
import * as schema from '../../db/drizzle-schema'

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
 * Iterates through all stream manifests, evaluates retention policies,
 * and compacts streams that meet policy thresholds.
 *
 * @param db - Database instance
 * @param config - Optional configuration (dryRun, etc.)
 * @returns Compaction report with metrics and details
 */
export async function compactStreamsFunction(
  db: HubDatabase,
  config?: CompactStreamsConfig
): Promise<CompactionReport> {
  const startTime = Date.now()
  const report: CompactionReport = {
    streamsChecked: 0,
    streamsCompacted: 0,
    streamsFailed: 0,
    totalEventsRemoved: 0,
    totalDurationMs: 0,
    details: [],
  }

  console.log('[scheduler/functions] compactStreamsFunction starting', {
    dryRun: config?.dryRun ?? false,
  })

  // Get all stream manifests
  const manifests = db.select().from(schema.streamManifest).all()
  report.streamsChecked = manifests.length

  console.log(`[scheduler/functions] Checking ${manifests.length} stream(s)`)

  for (const manifest of manifests) {
    // Parse retention policy (if custom one set), otherwise use default
    let policy: RetentionPolicy = DEFAULT_RETENTION_POLICY
    if (manifest.retention_policy) {
      try {
        policy = JSON.parse(manifest.retention_policy) as RetentionPolicy
      } catch (error) {
        console.warn(
          `[scheduler/functions] Failed to parse retention_policy for ${manifest.stream_name}:`,
          error
        )
        // Fall back to default policy
      }
    }

    // Check if compaction is needed
    const check = shouldCompact(manifest, policy)

    if (!check.should) {
      report.details.push({
        streamName: manifest.stream_name,
        action: 'skipped',
        reason: check.reason,
      })
      continue
    }

    // Compact (unless dry run)
    if (config?.dryRun) {
      console.log(`[scheduler/functions] Would compact ${manifest.stream_name}: ${check.reason}`)
      report.details.push({
        streamName: manifest.stream_name,
        action: 'would_compact',
        reason: check.reason,
      })
      continue
    }

    // Perform actual compaction
    try {
      console.log(`[scheduler/functions] Compacting ${manifest.stream_name}: ${check.reason}`)
      const result = await compactStream(db, manifest.stream_name)
      report.streamsCompacted++
      report.totalEventsRemoved += result.eventsRemoved

      report.details.push({
        streamName: manifest.stream_name,
        action: 'compacted',
        reason: check.reason,
        eventsRemoved: result.eventsRemoved,
        durationMs: result.durationMs,
      })

      console.log(
        `[scheduler/functions] Compacted ${manifest.stream_name}: ` +
          `${result.eventsRemoved} events removed in ${result.durationMs}ms`
      )
    } catch (error) {
      report.streamsFailed++
      const errorMessage = error instanceof Error ? error.message : String(error)

      report.details.push({
        streamName: manifest.stream_name,
        action: 'failed',
        reason: check.reason,
        error: errorMessage,
      })

      console.error(
        `[scheduler/functions] Failed to compact ${manifest.stream_name}:`,
        errorMessage
      )
    }
  }

  report.totalDurationMs = Date.now() - startTime

  console.log('[scheduler/functions] compactStreamsFunction completed:', {
    streamsChecked: report.streamsChecked,
    streamsCompacted: report.streamsCompacted,
    streamsFailed: report.streamsFailed,
    totalEventsRemoved: report.totalEventsRemoved,
    totalDurationMs: report.totalDurationMs,
  })

  return report
}
