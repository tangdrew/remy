/**
 * Test Database Utilities
 *
 * Provides PGlite-based in-memory Postgres for tests.
 * This gives us the same Postgres compatibility as production
 * while keeping tests fast and isolated.
 */

import { drizzle } from 'drizzle-orm/pglite'
import { PGlite } from '@electric-sql/pglite'
import { sql } from 'drizzle-orm'
import * as schema from './drizzle-schema'
import { initDb, resetDb } from './instance'

export type TestDatabase = ReturnType<typeof drizzle<typeof schema>>

// Re-export resetDb for test cleanup
export { resetDb }

/**
 * Create an in-memory PGlite database for tests.
 * Schema is created automatically.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  // Create in-memory PGlite instance
  const client = new PGlite()
  const db = drizzle(client, { schema })

  // Create all tables using raw SQL that matches our schema
  await createSchema(db)

  return db
}

/**
 * Create schema tables in the database
 */
async function createSchema(db: TestDatabase): Promise<void> {
  // Create threads table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      title TEXT,
      status TEXT DEFAULT 'active' NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      is_title_generated BOOLEAN DEFAULT false,
      tool_config JSONB,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_threads_status ON threads(status)`)

  // Create messages table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT DEFAULT 'completed' NOT NULL,
      error TEXT,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id, created_at)`
  )

  // Create tool_calls table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS tool_calls (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      tool TEXT NOT NULL,
      arguments JSONB NOT NULL,
      worker_id TEXT,
      status TEXT DEFAULT 'pending' NOT NULL,
      result JSONB,
      error JSONB,
      started_at TIMESTAMP,
      completed_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tool_calls_status ON tool_calls(status)`)
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tool_calls_thread ON tool_calls(thread_id)`)

  // Create approvals table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      call_id TEXT NOT NULL,
      tool TEXT NOT NULL,
      arguments JSONB NOT NULL,
      summary TEXT,
      status TEXT DEFAULT 'pending' NOT NULL,
      decided_by TEXT,
      decided_at TIMESTAMP,
      expires_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status)`)

  // Create workers table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      name TEXT,
      secret_hash TEXT NOT NULL,
      platform JSONB,
      capabilities JSONB,
      tools JSONB,
      status TEXT DEFAULT 'offline' NOT NULL,
      last_heartbeat TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  // Create schedules table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cron TEXT NOT NULL,
      enabled BOOLEAN DEFAULT true NOT NULL,
      prompt TEXT NOT NULL,
      thread_title_template TEXT,
      allowed_tools JSONB,
      next_run_at TIMESTAMP,
      last_run_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      type TEXT DEFAULT 'recurring' NOT NULL,
      run_at TIMESTAMP,
      timezone TEXT DEFAULT 'America/New_York' NOT NULL,
      execution TEXT DEFAULT 'agent' NOT NULL,
      function TEXT,
      function_config JSONB,
      retry_enabled BOOLEAN DEFAULT false NOT NULL,
      max_retries INTEGER DEFAULT 3 NOT NULL,
      retry_delay_ms INTEGER DEFAULT 60000 NOT NULL,
      retry_backoff_multiplier REAL DEFAULT 2.0 NOT NULL,
      locked_by TEXT,
      locked_at TIMESTAMP
    )
  `)

  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_schedules_lock ON schedules(enabled, next_run_at, locked_by)`
  )

  // Create schedule_runs table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS schedule_runs (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
      execution TEXT DEFAULT 'agent' NOT NULL,
      thread_id TEXT,
      result JSONB,
      started_at TIMESTAMP NOT NULL,
      completed_at TIMESTAMP,
      duration_ms INTEGER,
      status TEXT NOT NULL,
      error_type TEXT,
      error_message TEXT,
      error_stack TEXT,
      attempt_number INTEGER DEFAULT 1 NOT NULL,
      retry_of_run_id TEXT,
      triggered_by TEXT DEFAULT 'cron' NOT NULL,
      scheduled_time TIMESTAMP NOT NULL
    )
  `)

  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_schedule_runs_schedule_id ON schedule_runs(schedule_id, started_at)`
  )
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS idx_schedule_runs_status ON schedule_runs(status, started_at)`
  )

  // Create clients table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT,
      secret_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  // Create client_subscriptions table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS client_subscriptions (
      client_id TEXT PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      subscribed_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  // Create session_mappings table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS session_mappings (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      opencode_session_id TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  // Create tasks table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      source_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'inbox' NOT NULL,
      priority INTEGER DEFAULT 0,
      due_at TIMESTAMP,
      scheduled_at TIMESTAMP,
      project TEXT,
      tags JSONB,
      obsidian_file TEXT,
      obsidian_line INTEGER,
      obsidian_checksum TEXT,
      obsidian_synced_at TIMESTAMP,
      thread_id TEXT REFERENCES threads(id) ON DELETE SET NULL,
      agent_actionable INTEGER DEFAULT 0,
      sort_order TEXT,
      completed_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)

  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)`)
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at)`)
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tasks_source ON tasks(source, source_id)`)
  await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_tasks_sort_order ON tasks(sort_order)`)

  // Create settings table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `)
}

/**
 * Clean all data from test database (keeps schema)
 */
export async function cleanTestDatabase(db: TestDatabase): Promise<void> {
  // Delete in order to respect foreign keys
  await db.execute(sql`DELETE FROM client_subscriptions`)
  await db.execute(sql`DELETE FROM clients`)
  await db.execute(sql`DELETE FROM session_mappings`)
  await db.execute(sql`DELETE FROM schedule_runs`)
  await db.execute(sql`DELETE FROM schedules`)
  await db.execute(sql`DELETE FROM approvals`)
  await db.execute(sql`DELETE FROM tool_calls`)
  await db.execute(sql`DELETE FROM messages`)
  await db.execute(sql`DELETE FROM tasks`)
  await db.execute(sql`DELETE FROM workers`)
  await db.execute(sql`DELETE FROM threads`)
  await db.execute(sql`DELETE FROM settings`)
}

/**
 * Initialize test database and set up the singleton.
 *
 * Usage in tests:
 *   beforeAll(async () => { await initTestDb() })
 *   afterAll(() => { resetDb() })
 *
 * Or for per-test isolation:
 *   beforeEach(async () => { await initTestDb() })
 *   afterEach(() => { resetDb() })
 */
export async function initTestDb(): Promise<TestDatabase> {
  // Reset any existing db first to ensure clean state
  resetDb()

  // Create fresh test database
  const db = await createTestDatabase()

  // Initialize the singleton
  // Note: TestDatabase is compatible with HubDatabase for query purposes
  initDb(db as any)

  return db
}
