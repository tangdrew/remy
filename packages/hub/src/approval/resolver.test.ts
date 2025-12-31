/**
 * Tests for tool access resolver
 */

import { describe, expect, it, beforeEach, afterEach } from 'bun:test'
import type { ToolConfig } from '@remy/core'
import { resolveToolAccess, doesToolNeedApproval, isToolDisabled } from './resolver'
import { sql } from 'drizzle-orm'
import { setThreadsDatabase, createThread } from '../db/queries/threads'
import { setSettingsDatabase, setToolDefaults } from '../db/queries/settings'
import { createDrizzleDatabase } from '../db/drizzle-client'

describe('Tool Access Resolver', () => {
  let testThreadId: string

  beforeEach(async () => {
    // Create in-memory database for testing
    const db = createDrizzleDatabase(':memory:')

    // Create minimal schema for testing
    db.run(sql`
      CREATE TABLE threads (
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

    db.run(sql`
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `)

    db.run(sql`
      CREATE TABLE outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stream_name TEXT NOT NULL,
        event_json TEXT NOT NULL,
        txid TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        published_at TEXT
      )
    `)

    setThreadsDatabase(db)
    setSettingsDatabase(db)

    // Create test thread
    const thread = await createThread({
      sourceType: 'user',
      title: 'Test Thread',
    })
    testThreadId = thread.id
  })

  it('defaults to approval when no config exists', () => {
    const resolution = resolveToolAccess(testThreadId, 'some_tool')
    expect(resolution.accessLevel).toBe('approval')
    expect(resolution.needsApproval).toBe(true)
    expect(resolution.isDisabled).toBe(false)
  })

  it('uses global defaults when no thread config', async () => {
    // Set global defaults
    const globalConfig: ToolConfig = {
      shell_exec: 'disabled',
      fs_read: 'auto',
      fs_write: 'approval',
    }
    await setToolDefaults(globalConfig)

    // Test disabled tool
    expect(resolveToolAccess(testThreadId, 'shell_exec').accessLevel).toBe('disabled')
    expect(isToolDisabled(testThreadId, 'shell_exec')).toBe(true)

    // Test auto-approved tool
    expect(resolveToolAccess(testThreadId, 'fs_read').accessLevel).toBe('auto')
    expect(doesToolNeedApproval(testThreadId, 'fs_read')).toBe(false)

    // Test approval required tool
    expect(resolveToolAccess(testThreadId, 'fs_write').accessLevel).toBe('approval')
    expect(doesToolNeedApproval(testThreadId, 'fs_write')).toBe(true)

    // Tool not in config defaults to approval
    expect(resolveToolAccess(testThreadId, 'unknown_tool').accessLevel).toBe('approval')
  })

  it('thread config overrides global defaults', async () => {
    // Set global defaults
    const globalConfig: ToolConfig = {
      shell_exec: 'disabled',
      fs_write: 'approval',
    }
    await setToolDefaults(globalConfig)

    // Set thread-specific config
    const threadConfig: ToolConfig = {
      shell_exec: 'auto', // Override global disabled
      fs_write: 'disabled', // Override global approval
    }

    // Update thread with custom config
    const { updateThread } = await import('../db/queries/threads')
    await updateThread(testThreadId, { toolConfig: threadConfig })

    // Thread config should override global
    expect(resolveToolAccess(testThreadId, 'shell_exec').accessLevel).toBe('auto')
    expect(resolveToolAccess(testThreadId, 'fs_write').accessLevel).toBe('disabled')
  })

  it('convenience functions work correctly', () => {
    const resolution = resolveToolAccess(testThreadId, 'test_tool')

    // For approval level
    expect(doesToolNeedApproval(testThreadId, 'test_tool')).toBe(true)
    expect(isToolDisabled(testThreadId, 'test_tool')).toBe(false)
  })
})
