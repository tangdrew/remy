/**
 * Migrate Command - Run database migrations
 *
 * Usage:
 * - remy migrate - Run all pending migrations
 * - remy migrate --verbose - Run with detailed output
 *
 * Note: Requires DATABASE_URL environment variable to be set.
 * For development, use `bun run db:push` in packages/hub instead.
 */

import { Command } from 'commander'

interface MigrateOptions {
  verbose?: boolean
}

/**
 * Run database migrations
 *
 * Note: With Postgres, migrations are handled by drizzle-kit.
 * Use `bun run db:push` or `bun run db:migrate` in packages/hub.
 */
async function runMigrate(options: MigrateOptions): Promise<void> {
  const verbose = options.verbose ?? true

  console.log('🗄️  Database Migration\n')

  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL environment variable is required.')
    console.log('\nSet it to your Postgres connection string, e.g.:')
    console.log('  export DATABASE_URL="postgresql://user:pass@localhost:5432/remy"')
    process.exit(1)
  }

  console.log('ℹ️  With Postgres, migrations are handled by drizzle-kit.')
  console.log('')
  console.log('Available commands (run from packages/hub):')
  console.log('  bun run db:generate  - Generate migration files from schema changes')
  console.log('  bun run db:push      - Push schema directly to database (dev)')
  console.log('  bun run db:migrate   - Run pending migrations (production)')
  console.log('  bun run db:studio    - Open Drizzle Studio to browse data')
  console.log('')

  if (verbose) {
    console.log(`Database: ${process.env.DATABASE_URL.replace(/:[^:@]+@/, ':***@')}`)
  }

  console.log('✅ Use the commands above to manage your database schema.')
}

/**
 * Migrate command definition
 */
export const migrateCommand = new Command('migrate')
  .description('Show database migration instructions (uses Postgres via drizzle-kit)')
  .option('-v, --verbose', 'Show database connection info', true)
  .option('-q, --quiet', 'Disable verbose logging', false)
  .action((options) => {
    // Handle quiet flag
    if (options.quiet) {
      options.verbose = false
    }
    return runMigrate(options)
  })
