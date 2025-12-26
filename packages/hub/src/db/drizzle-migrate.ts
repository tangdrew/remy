/**
 * Drizzle Database Migration Utility
 *
 * Creates and updates the database schema using Drizzle ORM.
 * Phase 2 of migration plan: Hub Database Migration to Drizzle
 *
 * Usage:
 *   bun run packages/hub/src/db/drizzle-migrate.ts [--db-path <path>]
 */

import { sql } from 'drizzle-orm'
import { createDrizzleDatabase } from './drizzle-client'

interface MigrateOptions {
  dbPath?: string
  verbose?: boolean
}

/**
 * Create all tables if they don't exist
 */
export async function runMigrations(options: MigrateOptions = {}): Promise<void> {
  const dbPath = options.dbPath ?? '.data/hub.db'
  const verbose = options.verbose ?? true

  if (verbose) {
    console.log(`[migrate] Opening database: ${dbPath}`)
  }

  const db = createDrizzleDatabase(dbPath)

  // Create tables using raw SQL
  // Note: In production, you would use drizzle-kit push or drizzle-kit migrate
  // This is a simplified version for initial setup

  if (verbose) {
    console.log('[migrate] Creating tables...')
  }

  db.run(sql`
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      title TEXT,
      status TEXT DEFAULT 'active' NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS tool_calls (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      tool TEXT NOT NULL,
      arguments TEXT NOT NULL,
      worker_id TEXT,
      status TEXT DEFAULT 'pending' NOT NULL,
      result TEXT,
      error TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      call_id TEXT NOT NULL,
      tool TEXT NOT NULL,
      arguments TEXT NOT NULL,
      summary TEXT,
      status TEXT DEFAULT 'pending' NOT NULL,
      decided_by TEXT,
      decided_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      name TEXT,
      secret_hash TEXT NOT NULL,
      platform TEXT,
      capabilities TEXT,
      tools TEXT,
      status TEXT DEFAULT 'offline' NOT NULL,
      last_heartbeat TEXT,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cron TEXT NOT NULL,
      enabled INTEGER DEFAULT 1 NOT NULL,
      prompt TEXT NOT NULL,
      thread_title_template TEXT,
      allowed_tools TEXT,
      next_run_at TEXT,
      last_run_at TEXT,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT,
      secret_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS client_subscriptions (
      client_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      subscribed_at TEXT NOT NULL
    )
  `)

  db.run(sql`
    CREATE TABLE IF NOT EXISTS session_mappings (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      opencode_session_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  // Create outbox table
  if (verbose) {
    console.log('[migrate] Creating outbox table...')
  }

  db.run(sql`
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stream_name TEXT NOT NULL,
      event_json TEXT NOT NULL,
      txid TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      published_at TEXT
    )
  `)

  // Create index for efficient unpublished event queries
  db.run(sql`
    CREATE INDEX IF NOT EXISTS idx_outbox_unpublished 
    ON outbox(stream_name, id) 
    WHERE published_at IS NULL
  `)

  if (verbose) {
    console.log('[migrate] Migration complete!')
  }
}

// CLI entry point
if (import.meta.main) {
  const args = process.argv.slice(2)
  let dbPath: string | undefined

  // Parse --db-path argument
  const dbPathIndex = args.indexOf('--db-path')
  if (dbPathIndex !== -1 && args[dbPathIndex + 1]) {
    dbPath = args[dbPathIndex + 1]
  }

  console.log('='.repeat(50))
  console.log('Drizzle Migration Utility')
  console.log('='.repeat(50))
  console.log()

  runMigrations({ dbPath, verbose: true })
    .then(() => {
      console.log()
      console.log('='.repeat(50))
      console.log('Migration successful!')
      console.log('='.repeat(50))
      process.exit(0)
    })
    .catch((error) => {
      console.error('Migration failed:', error)
      process.exit(1)
    })
}
