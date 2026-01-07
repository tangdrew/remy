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
 *
 * @deprecated Stream manifest removed as part of Zero Sync migration
 */
async function showStatus(options: CompactOptions): Promise<void> {
  console.log('⚠️  Stream compaction status is no longer available.')
  console.log('   The stream manifest table was removed as part of the Zero Sync migration.')
  console.log('   Use `remy compact run --dry-run` to see what would be compacted.')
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
