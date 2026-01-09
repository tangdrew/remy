/**
 * Tests for tool access resolver
 */

import { describe, expect, it, beforeEach, afterEach } from 'bun:test'
import type { ToolConfig } from '@remy/core'
import { resolveToolAccess, doesToolNeedApproval, isToolDisabled } from './resolver'
import { initTestDb, resetDb, cleanTestDatabase, type TestDatabase } from '../db/test-utils'
import { createThread } from '../db/queries/threads'
import { setToolDefaults } from '../db/queries/settings'

describe('Tool Access Resolver', () => {
  let testThreadId: string
  let db: TestDatabase

  beforeEach(async () => {
    // Initialize test database singleton
    db = await initTestDb()

    // Create test thread
    const thread = await createThread({
      sourceType: 'user',
      title: 'Test Thread',
    })
    testThreadId = thread.id
  })

  afterEach(async () => {
    // Clean database between tests
    await cleanTestDatabase(db)
    resetDb()
  })

  it('defaults to approval when no config exists', async () => {
    const resolution = await resolveToolAccess(testThreadId, 'some_tool')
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
    expect((await resolveToolAccess(testThreadId, 'shell_exec')).accessLevel).toBe('disabled')
    expect(await isToolDisabled(testThreadId, 'shell_exec')).toBe(true)

    // Test auto-approved tool
    expect((await resolveToolAccess(testThreadId, 'fs_read')).accessLevel).toBe('auto')
    expect(await doesToolNeedApproval(testThreadId, 'fs_read')).toBe(false)

    // Test approval required tool
    expect((await resolveToolAccess(testThreadId, 'fs_write')).accessLevel).toBe('approval')
    expect(await doesToolNeedApproval(testThreadId, 'fs_write')).toBe(true)

    // Tool not in config defaults to approval
    expect((await resolveToolAccess(testThreadId, 'unknown_tool')).accessLevel).toBe('approval')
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
    expect((await resolveToolAccess(testThreadId, 'shell_exec')).accessLevel).toBe('auto')
    expect((await resolveToolAccess(testThreadId, 'fs_write')).accessLevel).toBe('disabled')
  })

  it('convenience functions work correctly', async () => {
    const resolution = await resolveToolAccess(testThreadId, 'test_tool')

    // For approval level
    expect(await doesToolNeedApproval(testThreadId, 'test_tool')).toBe(true)
    expect(await isToolDisabled(testThreadId, 'test_tool')).toBe(false)
  })
})
