/**
 * Compact Command - Manage stream compaction
 *
 * Commands:
 * - remy compact run [--dry-run] - Run compaction on all streams
 * - remy compact stream <name> - Compact a specific stream
 * - remy compact status - Show compaction status for all streams
 */

import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { Command } from 'commander'
import { createDrizzleDatabase } from '@remy/hub/db'
import { runMigrations } from '@remy/hub/db/drizzle-migrate'
import { compactStream, CompactionError } from '@remy/hub/streams/compaction'
import { compactStreamsFunction } from '@remy/hub/scheduler/functions/compact-streams'
import { shouldCompact, DEFAULT_RETENTION_POLICY } from '@remy/hub/streams/retention'
import { streamManifest } from '@remy/hub/db/drizzle-schema'

interface CompactOptions {
  dataDir?: string
  dryRun?: boolean
  verbose?: boolean
}

/**
 * Get database connection
 */
function getDatabase(dataDir: string) {
  const dbPath = join(dataDir, 'hub.db')
  if (!existsSync(dbPath)) {
    console.error(`❌ Database not found at ${dbPath}`)
    console.error('   Run `remy dev` first to initialize the database.')
    process.exit(1)
  }
  return createDrizzleDatabase(dbPath)
}

/**
 * Run compaction on all streams based on retention policies
 */
async function runCompaction(options: CompactOptions): Promise<void> {
  const dataDir = options.dataDir ?? join(process.cwd(), '.data')
  const dryRun = options.dryRun ?? false

  console.log(`📦 Running stream compaction${dryRun ? ' (dry run)' : ''}...\n`)

  const db = getDatabase(dataDir)

  try {
    const report = await compactStreamsFunction(db, { dryRun })

    console.log('━'.repeat(50))
    console.log('Compaction Report')
    console.log('━'.repeat(50))
    console.log(`Streams checked:   ${report.streamsChecked}`)
    console.log(`Streams compacted: ${report.streamsCompacted}`)
    console.log(`Streams failed:    ${report.streamsFailed}`)
    console.log(`Events removed:    ${report.totalEventsRemoved}`)
    console.log(`Total duration:    ${report.totalDurationMs}ms`)
    console.log('━'.repeat(50))

    if (report.details.length > 0) {
      console.log('\nDetails:')
      for (const detail of report.details) {
        const icon =
          detail.action === 'compacted'
            ? '✅'
            : detail.action === 'failed'
              ? '❌'
              : detail.action === 'would_compact'
                ? '🔄'
                : '⏭️'
        console.log(`  ${icon} ${detail.streamName}: ${detail.action}`)
        if (detail.reason) {
          console.log(`     Reason: ${detail.reason}`)
        }
        if (detail.eventsRemoved !== undefined) {
          console.log(`     Events removed: ${detail.eventsRemoved}`)
        }
        if (detail.error) {
          console.log(`     Error: ${detail.error}`)
        }
      }
    }

    if (dryRun) {
      console.log('\n💡 This was a dry run. No data was modified.')
      console.log('   Run without --dry-run to actually compact streams.')
    }
  } catch (error) {
    console.error('❌ Compaction failed:', error)
    process.exit(1)
  }
}

/**
 * Compact a specific stream
 */
async function compactStreamCommand(streamName: string, options: CompactOptions): Promise<void> {
  const dataDir = options.dataDir ?? join(process.cwd(), '.data')
  const streamsDataDir = join(dataDir, 'streams')

  console.log(`📦 Compacting stream: ${streamName}\n`)

  const db = getDatabase(dataDir)

  try {
    const result = await compactStream(db, streamName, {
      resetStreamFiles: true,
      streamsDataDir,
      minEventsToCompact: 100,
    })

    console.log('━'.repeat(50))
    console.log('Compaction Complete')
    console.log('━'.repeat(50))
    console.log(`Stream:          ${result.streamName}`)
    console.log(`Epoch:           ${result.fromEpoch} → ${result.toEpoch}`)
    console.log(`Events removed:  ${result.eventsRemoved}`)
    console.log(`Events retained: ${result.eventsRetained}`)
    console.log(`Snapshot events: ${result.snapshotEventCount}`)
    console.log(`Duration:        ${result.durationMs}ms`)
    console.log(`New earliest:    ${result.newEarliestOffset}`)
    console.log(`Stream reset:    ${result.streamFilesReset ? 'Yes' : 'No'}`)
    console.log('━'.repeat(50))

    if (result.streamFilesReset) {
      console.log('\n💡 Stream files were reset. The publisher will re-publish all events.')
      console.log('   This happens automatically when the hub server is running.')
    }
  } catch (error) {
    if (error instanceof CompactionError) {
      console.error(`❌ Compaction failed: ${error.message}`)
      console.error(`   Code: ${error.code}`)
    } else {
      console.error('❌ Compaction failed:', error)
    }
    process.exit(1)
  }
}

/**
 * Show compaction status for all streams
 */
async function showStatus(options: CompactOptions): Promise<void> {
  const dataDir = options.dataDir ?? join(process.cwd(), '.data')

  console.log('📊 Stream Compaction Status\n')

  const db = getDatabase(dataDir)

  try {
    const manifests = db.select().from(streamManifest).all()

    if (manifests.length === 0) {
      console.log('No streams found.')
      return
    }

    console.log('━'.repeat(80))
    console.log(
      'Stream'.padEnd(30) +
        'Epoch'.padEnd(8) +
        'Events'.padEnd(12) +
        'Last Compacted'.padEnd(20) +
        'Should Compact'
    )
    console.log('━'.repeat(80))

    for (const manifest of manifests) {
      const eventCount = manifest.total_events_published - manifest.total_events_compacted
      const lastCompacted = manifest.last_compacted_at
        ? new Date(manifest.last_compacted_at).toLocaleDateString()
        : 'Never'

      // Parse retention policy or use default
      let policy = DEFAULT_RETENTION_POLICY
      if (manifest.retention_policy) {
        try {
          policy = { ...DEFAULT_RETENTION_POLICY, ...JSON.parse(manifest.retention_policy) }
        } catch {
          // Use default
        }
      }

      const check = shouldCompact(manifest, policy)

      console.log(
        manifest.stream_name.padEnd(30) +
          String(manifest.current_epoch).padEnd(8) +
          String(eventCount).padEnd(12) +
          lastCompacted.padEnd(20) +
          (check.should ? `Yes (${check.reason})` : 'No')
      )
    }

    console.log('━'.repeat(80))
  } catch (error) {
    console.error('❌ Failed to get status:', error)
    process.exit(1)
  }
}

/**
 * Compact command definition
 */
export const compactCommand = new Command('compact').description('Manage stream compaction')

compactCommand
  .command('run')
  .description('Run compaction on all streams based on retention policies')
  .option('--data-dir <path>', 'Directory for database storage', '.data')
  .option('--dry-run', 'Show what would be compacted without making changes', false)
  .option('-v, --verbose', 'Enable verbose logging', false)
  .action(runCompaction)

compactCommand
  .command('stream <name>')
  .description('Compact a specific stream immediately')
  .option('--data-dir <path>', 'Directory for database storage', '.data')
  .option('-v, --verbose', 'Enable verbose logging', false)
  .action(compactStreamCommand)

compactCommand
  .command('status')
  .description('Show compaction status for all streams')
  .option('--data-dir <path>', 'Directory for database storage', '.data')
  .action(showStatus)
