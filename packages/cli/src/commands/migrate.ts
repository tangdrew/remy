/**
 * Migrate Command - Run database migrations
 *
 * Usage:
 * - remy migrate - Run all pending migrations
 * - remy migrate --verbose - Run with detailed output
 */

import { join } from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { Command } from 'commander'
import { runMigrations } from '@remy/hub/db/drizzle-migrate'

interface MigrateOptions {
  dataDir?: string
  verbose?: boolean
}

/**
 * Run database migrations
 */
async function runMigrate(options: MigrateOptions): Promise<void> {
  const dataDir = options.dataDir ?? join(process.cwd(), '.data')
  const verbose = options.verbose ?? true

  console.log('🗄️  Running database migrations...\n')

  // Create data directory if it doesn't exist
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true })
    console.log(`📁 Created data directory: ${dataDir}`)
  }

  const dbPath = join(dataDir, 'hub.db')

  try {
    await runMigrations({ dbPath, verbose })
    console.log('\n✅ Migrations complete!')
  } catch (error) {
    console.error('❌ Migration failed:', error)
    process.exit(1)
  }
}

/**
 * Migrate command definition
 */
export const migrateCommand = new Command('migrate')
  .description('Run database migrations')
  .option('--data-dir <path>', 'Directory for database storage', '.data')
  .option('-v, --verbose', 'Enable verbose logging', true)
  .option('-q, --quiet', 'Disable verbose logging', false)
  .action((options) => {
    // Handle quiet flag
    if (options.quiet) {
      options.verbose = false
    }
    return runMigrate(options)
  })
