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
  // Use DATABASE_URL from environment, or explicit dbPath if provided
  const connectionString = options.dbPath ?? process.env.DATABASE_URL
  const verbose = options.verbose ?? true

  if (verbose) {
    console.log(`[migrate] Opening database: ${connectionString ?? '(from DATABASE_URL)'}`)
  }

  const db = createDrizzleDatabase(connectionString)

  // Create tables using raw SQL
  // Note: In production, you would use drizzle-kit push or drizzle-kit migrate
  // This is a simplified version for initial setup

  if (verbose) {
    console.log('[migrate] Creating tables...')
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      title TEXT,
      status TEXT DEFAULT 'active' NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      is_title_generated INTEGER DEFAULT 0 NOT NULL,
      tool_config TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  // Add new columns to existing threads table (for existing databases)
  if (verbose) {
    console.log('[migrate] Adding new threads columns if missing...')
  }

  const threadsInfo = (await db.execute(
    sql.raw(`PRAGMA table_info(threads)`)
  )) as unknown as Array<{ name: string }>
  const threadsColumns = new Set(threadsInfo.map((col) => col.name))

  const addThreadsColumn = async (column: string, definition: string) => {
    if (threadsColumns.has(column)) {
      if (verbose) {
        console.log(`[migrate] Column threads.${column} already exists`)
      }
      return
    }
    await db.execute(sql.raw(`ALTER TABLE threads ADD COLUMN ${column} ${definition}`))
    if (verbose) {
      console.log(`[migrate] Added column threads.${column}`)
    }
  }

  await addThreadsColumn('is_title_generated', 'INTEGER DEFAULT 0 NOT NULL')
  await addThreadsColumn('tool_config', 'TEXT')

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)

  await db.execute(sql`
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

  await db.execute(sql`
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

  await db.execute(sql`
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

  await db.execute(sql`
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
      created_at TEXT NOT NULL,
      type TEXT DEFAULT 'recurring' NOT NULL,
      run_at TEXT,
      timezone TEXT DEFAULT 'America/New_York' NOT NULL,
      execution TEXT DEFAULT 'agent' NOT NULL,
      function TEXT,
      function_config TEXT,
      retry_enabled INTEGER DEFAULT 0 NOT NULL,
      max_retries INTEGER DEFAULT 3 NOT NULL,
      retry_delay_ms INTEGER DEFAULT 60000 NOT NULL,
      retry_backoff_multiplier REAL DEFAULT 2.0 NOT NULL,
      locked_by TEXT,
      locked_at TEXT
    )
  `)

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS schedule_runs (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL,
      execution TEXT DEFAULT 'agent' NOT NULL,
      thread_id TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_ms INTEGER,
      status TEXT NOT NULL,
      error_type TEXT,
      error_message TEXT,
      error_stack TEXT,
      attempt_number INTEGER DEFAULT 1 NOT NULL,
      retry_of_run_id TEXT,
      triggered_by TEXT DEFAULT 'cron' NOT NULL,
      scheduled_time TEXT NOT NULL,
      FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE
    )
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_schedule_runs_schedule_id
    ON schedule_runs(schedule_id, started_at)
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_schedule_runs_status
    ON schedule_runs(status, started_at)
  `)

  // Add new columns to existing schedules table (for existing databases)
  // SQLite requires individual ALTER TABLE statements for each column
  if (verbose) {
    console.log('[migrate] Adding new schedule columns if missing...')
  }

  // Get existing columns for schedules table
  const tableInfo = (await db.execute(
    sql.raw(`PRAGMA table_info(schedules)`)
  )) as unknown as Array<{ name: string }>
  const existingColumns = new Set(tableInfo.map((col) => col.name))

  const addColumnIfNotExists = async (table: string, column: string, definition: string) => {
    if (existingColumns.has(column)) {
      if (verbose) {
        console.log(`[migrate] Column ${table}.${column} already exists`)
      }
      return
    }
    await db.execute(sql.raw(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`))
    if (verbose) {
      console.log(`[migrate] Added column ${table}.${column}`)
    }
  }

  await addColumnIfNotExists('schedules', 'type', "TEXT DEFAULT 'recurring' NOT NULL")
  await addColumnIfNotExists('schedules', 'run_at', 'TEXT')
  await addColumnIfNotExists('schedules', 'timezone', "TEXT DEFAULT 'America/New_York' NOT NULL")
  await addColumnIfNotExists('schedules', 'execution', "TEXT DEFAULT 'agent' NOT NULL")
  await addColumnIfNotExists('schedules', 'function', 'TEXT')
  await addColumnIfNotExists('schedules', 'function_config', 'TEXT')
  await addColumnIfNotExists('schedules', 'retry_enabled', 'INTEGER DEFAULT 0 NOT NULL')
  await addColumnIfNotExists('schedules', 'max_retries', 'INTEGER DEFAULT 3 NOT NULL')
  await addColumnIfNotExists('schedules', 'retry_delay_ms', 'INTEGER DEFAULT 60000 NOT NULL')
  await addColumnIfNotExists('schedules', 'retry_backoff_multiplier', 'REAL DEFAULT 2.0 NOT NULL')
  await addColumnIfNotExists('schedules', 'locked_by', 'TEXT')
  await addColumnIfNotExists('schedules', 'locked_at', 'TEXT')

  // Add new columns to existing schedule_runs table (for existing databases)
  if (verbose) {
    console.log('[migrate] Adding new schedule_runs columns if missing...')
  }

  const scheduleRunsInfo = (await db.execute(
    sql.raw(`PRAGMA table_info(schedule_runs)`)
  )) as unknown as Array<{
    name: string
  }>
  const scheduleRunsColumns = new Set(scheduleRunsInfo.map((col) => col.name))

  const addScheduleRunsColumn = async (column: string, definition: string) => {
    if (scheduleRunsColumns.has(column)) {
      if (verbose) {
        console.log(`[migrate] Column schedule_runs.${column} already exists`)
      }
      return
    }
    await db.execute(sql.raw(`ALTER TABLE schedule_runs ADD COLUMN ${column} ${definition}`))
    if (verbose) {
      console.log(`[migrate] Added column schedule_runs.${column}`)
    }
  }

  await addScheduleRunsColumn('execution', "TEXT DEFAULT 'agent' NOT NULL")
  await addScheduleRunsColumn('result', 'TEXT')

  // Create index for efficient lock queries
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_schedules_lock
    ON schedules(enabled, next_run_at, locked_by)
  `)

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT,
      secret_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS client_subscriptions (
      client_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      subscribed_at TEXT NOT NULL
    )
  `)

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS session_mappings (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      opencode_session_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  // Create tasks table
  if (verbose) {
    console.log('[migrate] Creating tasks table...')
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      source_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'inbox' NOT NULL,
      priority INTEGER DEFAULT 0,
      due_at TEXT,
      scheduled_at TEXT,
      project TEXT,
      tags TEXT,
      obsidian_file TEXT,
      obsidian_line INTEGER,
      obsidian_checksum TEXT,
      obsidian_synced_at TEXT,
      thread_id TEXT,
      agent_actionable INTEGER DEFAULT 0,
      sort_order TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_tasks_status
    ON tasks(status)
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_tasks_due
    ON tasks(due_at)
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_tasks_source
    ON tasks(source, source_id)
  `)

  // Add sort_order column to existing tasks table (for existing databases)
  if (verbose) {
    console.log('[migrate] Adding sort_order column to tasks if missing...')
  }

  const tasksInfo = (await db.execute(sql.raw(`PRAGMA table_info(tasks)`))) as unknown as Array<{
    name: string
  }>
  const tasksColumns = new Set(tasksInfo.map((col) => col.name))

  if (!tasksColumns.has('sort_order')) {
    await db.execute(sql.raw(`ALTER TABLE tasks ADD COLUMN sort_order TEXT`))
    if (verbose) {
      console.log('[migrate] Added column tasks.sort_order')
    }
  } else if (verbose) {
    console.log('[migrate] Column tasks.sort_order already exists')
  }

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_tasks_sort_order
    ON tasks(sort_order)
  `)

  // Backfill sort_order for existing tasks that don't have one
  // This uses a simple incrementing pattern based on created_at order
  const tasksWithoutSortOrder = (await db.execute(
    sql.raw(`SELECT id FROM tasks WHERE sort_order IS NULL ORDER BY created_at ASC`)
  )) as unknown as Array<{ id: string }>

  if (tasksWithoutSortOrder.length > 0) {
    if (verbose) {
      console.log(`[migrate] Backfilling sort_order for ${tasksWithoutSortOrder.length} tasks...`)
    }

    // Import fractional indexing for backfill
    const { generateNKeysBetween } = await import('fractional-indexing')

    // Generate sort keys for all tasks at once (more evenly distributed)
    const sortKeys = generateNKeysBetween(null, null, tasksWithoutSortOrder.length)

    // Update each task with its sort order
    for (let i = 0; i < tasksWithoutSortOrder.length; i++) {
      const task = tasksWithoutSortOrder[i]
      if (!task) continue
      await db.execute(
        sql.raw(`UPDATE tasks SET sort_order = '${sortKeys[i]}' WHERE id = '${task.id}'`)
      )
    }

    if (verbose) {
      console.log(`[migrate] Backfilled sort_order for ${tasksWithoutSortOrder.length} tasks`)
    }
  }

  // Create outbox table
  if (verbose) {
    console.log('[migrate] Creating outbox table...')
  }

  await db.execute(sql`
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
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_outbox_unpublished 
    ON outbox(stream_name, id) 
    WHERE published_at IS NULL
  `)

  // Add epoch tracking columns to outbox (for compaction support)
  if (verbose) {
    console.log('[migrate] Adding epoch tracking columns to outbox if missing...')
  }

  const outboxInfo = (await db.execute(sql.raw(`PRAGMA table_info(outbox)`))) as unknown as Array<{
    name: string
  }>
  const outboxColumns = new Set(outboxInfo.map((col) => col.name))

  const addOutboxColumn = async (column: string, definition: string) => {
    if (outboxColumns.has(column)) {
      if (verbose) {
        console.log(`[migrate] Column outbox.${column} already exists`)
      }
      return
    }
    await db.execute(sql.raw(`ALTER TABLE outbox ADD COLUMN ${column} ${definition}`))
    if (verbose) {
      console.log(`[migrate] Added column outbox.${column}`)
    }
  }

  await addOutboxColumn('epoch', 'INTEGER NOT NULL DEFAULT 1')
  await addOutboxColumn('schema_version', 'INTEGER NOT NULL DEFAULT 1')
  await addOutboxColumn('compacted_at', 'TEXT')

  // Create index for epoch-based queries
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_outbox_epoch
    ON outbox(stream_name, epoch, id)
  `)

  // Create stream_manifest table for compaction tracking
  if (verbose) {
    console.log('[migrate] Creating stream_manifest table...')
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS stream_manifest (
      stream_name TEXT PRIMARY KEY,
      current_epoch INTEGER NOT NULL DEFAULT 1,
      earliest_offset TEXT NOT NULL DEFAULT '-1',
      latest_offset TEXT,
      latest_snapshot_offset TEXT,
      latest_snapshot_epoch INTEGER,
      latest_snapshot_event_count INTEGER,
      retention_policy TEXT,
      last_compacted_at TEXT,
      compaction_count INTEGER NOT NULL DEFAULT 0,
      total_events_published INTEGER NOT NULL DEFAULT 0,
      total_events_compacted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_manifest_compaction
    ON stream_manifest(last_compacted_at, current_epoch)
  `)

  // Create compaction_history table for audit logging
  if (verbose) {
    console.log('[migrate] Creating compaction_history table...')
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS compaction_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stream_name TEXT NOT NULL,
      from_epoch INTEGER NOT NULL,
      to_epoch INTEGER NOT NULL,
      from_offset TEXT NOT NULL,
      to_offset TEXT NOT NULL,
      snapshot_offset TEXT,
      snapshot_event_count INTEGER,
      events_removed INTEGER NOT NULL,
      events_retained INTEGER NOT NULL,
      duration_ms INTEGER,
      status TEXT NOT NULL,
      error_message TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT
    )
  `)

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_compaction_history_stream
    ON compaction_history(stream_name, started_at)
  `)

  // Create settings table
  if (verbose) {
    console.log('[migrate] Creating settings table...')
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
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
