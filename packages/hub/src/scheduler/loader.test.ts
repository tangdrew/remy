/**
 * Schedule Loader Tests
 */

import { describe, expect, test, beforeEach, afterEach } from 'bun:test'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseScheduleFile, loadScheduleFiles } from './loader'

describe('parseScheduleFile', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'schedule-loader-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  test('parses complete schedule file', async () => {
    const content = `---
name: Test Schedule
cron: "0 5 * * *"
timezone: America/Los_Angeles
enabled: true
thread_title_template: "Test: {{local_date}}"
allowed_tools:
  - shell_exec
  - obsidian_*
retry:
  enabled: true
  max_attempts: 5
  delay_ms: 30000
  backoff_multiplier: 1.5
---

# Test Prompt

This is the prompt content.

## Instructions

Do something useful.
`

    const filePath = join(tempDir, 'test-schedule.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.key).toBe('test-schedule')
    expect(schedule.name).toBe('Test Schedule')
    expect(schedule.type).toBe('recurring')
    expect(schedule.cron).toBe('0 5 * * *')
    expect(schedule.timezone).toBe('America/Los_Angeles')
    expect(schedule.enabled).toBe(true)
    expect(schedule.threadTitleTemplate).toBe('Test: {{local_date}}')
    expect(schedule.allowedTools).toEqual(['shell_exec', 'obsidian_*'])
    expect(schedule.retry.enabled).toBe(true)
    expect(schedule.retry.maxAttempts).toBe(5)
    expect(schedule.retry.delayMs).toBe(30000)
    expect(schedule.retry.backoffMultiplier).toBe(1.5)
    expect(schedule.prompt).toContain('# Test Prompt')
    expect(schedule.prompt).toContain('Do something useful.')
  })

  test('uses filename as name when not specified', async () => {
    const content = `---
cron: "0 0 * * *"
---

# Prompt
`

    const filePath = join(tempDir, 'my-cool-schedule.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.key).toBe('my-cool-schedule')
    expect(schedule.name).toBe('My Cool Schedule') // Title-cased
  })

  test('uses defaults for optional fields', async () => {
    const content = `---
cron: "0 0 * * *"
---

# Minimal Prompt
`

    const filePath = join(tempDir, 'minimal.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.timezone).toBe('UTC')
    expect(schedule.enabled).toBe(true)
    expect(schedule.allowedTools).toEqual([])
    expect(schedule.retry.enabled).toBe(false)
    expect(schedule.retry.maxAttempts).toBe(3)
    expect(schedule.retry.delayMs).toBe(60000)
    expect(schedule.retry.backoffMultiplier).toBe(2.0)
  })

  test('throws error when cron and run_at both missing', async () => {
    const content = `---
name: Missing Timing
---

# Prompt
`

    const filePath = join(tempDir, 'no-timing.md')
    await writeFile(filePath, content)

    await expect(parseScheduleFile(filePath)).rejects.toThrow("requires either 'cron' or 'run_at'")
  })

  test('throws error when prompt body is empty', async () => {
    const content = `---
cron: "0 0 * * *"
---
`

    const filePath = join(tempDir, 'empty-prompt.md')
    await writeFile(filePath, content)

    await expect(parseScheduleFile(filePath)).rejects.toThrow('prompt content')
  })

  test('parses one-time schedule', async () => {
    const content = `---
name: One Time Task
type: once
run_at: "2025-01-15T10:00:00Z"
---

# Run once prompt
`

    const filePath = join(tempDir, 'one-time.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.type).toBe('once')
    expect(schedule.runAt).toBeInstanceOf(Date)
    expect(schedule.runAt?.toISOString()).toBe('2025-01-15T10:00:00.000Z')
  })

  test('defaults execution to agent for backward compatibility', async () => {
    const content = `---
cron: "0 0 * * *"
---

# Agent prompt
`

    const filePath = join(tempDir, 'agent-default.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.execution).toBe('agent')
    expect(schedule.function).toBeUndefined()
  })

  test('parses function schedule with required function field', async () => {
    const content = `---
name: Task Sync
execution: function
function: obsidian.syncTasks
cron: "*/15 * * * *"
---

# Documentation only (not used as prompt)
`

    const filePath = join(tempDir, 'function-schedule.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.execution).toBe('function')
    expect(schedule.function).toBe('obsidian.syncTasks')
    expect(schedule.config).toBeUndefined()
  })

  test('parses function schedule with config', async () => {
    const content = `---
name: Task Cleanup
execution: function
function: tasks.cleanup
cron: "0 0 * * *"
config:
  olderThanDays: 30
  statuses:
    - done
    - cancelled
---

# Documentation
`

    const filePath = join(tempDir, 'function-with-config.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.execution).toBe('function')
    expect(schedule.function).toBe('tasks.cleanup')
    expect(schedule.config).toEqual({
      olderThanDays: 30,
      statuses: ['done', 'cancelled'],
    })
  })

  test('throws error when function schedule missing function field', async () => {
    const content = `---
name: Bad Function Schedule
execution: function
cron: "0 0 * * *"
---

# Missing function field
`

    const filePath = join(tempDir, 'missing-function.md')
    await writeFile(filePath, content)

    await expect(parseScheduleFile(filePath)).rejects.toThrow(
      "function schedules require 'function'"
    )
  })

  test('allows function schedule without prompt body', async () => {
    const content = `---
execution: function
function: obsidian.syncTasks
cron: "0 0 * * *"
---
`

    const filePath = join(tempDir, 'function-no-body.md')
    await writeFile(filePath, content)

    const schedule = await parseScheduleFile(filePath)

    expect(schedule.execution).toBe('function')
    expect(schedule.function).toBe('obsidian.syncTasks')
    expect(schedule.prompt).toBe('') // Body is empty but that's OK for function schedules
  })

  test('throws error when both cron and run_at specified', async () => {
    const content = `---
cron: "0 0 * * *"
run_at: "2025-01-15T10:00:00Z"
---

# Invalid - both timing methods
`

    const filePath = join(tempDir, 'both-timing.md')
    await writeFile(filePath, content)

    await expect(parseScheduleFile(filePath)).rejects.toThrow(
      "cannot have both 'cron' and 'run_at'"
    )
  })
})

describe('loadScheduleFiles', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'schedule-loader-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  test('loads all .md files from directory', async () => {
    // Create multiple schedule files
    await writeFile(
      join(tempDir, 'schedule-a.md'),
      `---
cron: "0 1 * * *"
---
# A
`
    )
    await writeFile(
      join(tempDir, 'schedule-b.md'),
      `---
cron: "0 2 * * *"
---
# B
`
    )
    // Non-md file should be ignored
    await writeFile(join(tempDir, 'readme.txt'), 'not a schedule')

    const schedules = await loadScheduleFiles(tempDir)

    expect(schedules.length).toBe(2)
    expect(schedules.map((s) => s.key).sort()).toEqual(['schedule-a', 'schedule-b'])
  })

  test('returns empty array for non-existent directory', async () => {
    const schedules = await loadScheduleFiles('/nonexistent/path')

    expect(schedules).toEqual([])
  })

  test('skips invalid files and continues', async () => {
    await writeFile(
      join(tempDir, 'valid.md'),
      `---
cron: "0 0 * * *"
---
# Valid
`
    )
    await writeFile(
      join(tempDir, 'invalid.md'),
      `---
# Missing cron
---
# Invalid
`
    )

    const schedules = await loadScheduleFiles(tempDir)

    expect(schedules.length).toBe(1)
    expect(schedules[0].key).toBe('valid')
  })
})
