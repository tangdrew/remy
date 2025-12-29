import { describe, expect, test, beforeEach, afterEach } from 'bun:test'
import { getVaultDiff, parseSinceDuration, type GetVaultDiffOptions } from './get-vault-diff'
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('getVaultDiff', () => {
  let testVaultPath: string
  let cacheDir: string

  beforeEach(async () => {
    // Create temporary vault directory
    testVaultPath = await mkdtemp(join(tmpdir(), 'vault-diff-test-'))
    cacheDir = join(testVaultPath, '.cache')
    await mkdir(cacheDir, { recursive: true })
    await mkdir(join(cacheDir, 'state'), { recursive: true })
  })

  afterEach(async () => {
    // Clean up test directory
    await rm(testVaultPath, { recursive: true, force: true })
  })

  describe('duration parsing', () => {
    test('parses hours (24h)', () => {
      const result = parseSinceDuration('24h')
      expect(result).toBeInstanceOf(Date)
      const hoursDiff = (Date.now() - result.getTime()) / (1000 * 60 * 60)
      expect(hoursDiff).toBeGreaterThanOrEqual(23.9)
      expect(hoursDiff).toBeLessThanOrEqual(24.1)
    })

    test('parses days (7d)', () => {
      const result = parseSinceDuration('7d')
      expect(result).toBeInstanceOf(Date)
      const daysDiff = (Date.now() - result.getTime()) / (1000 * 60 * 60 * 24)
      expect(daysDiff).toBeGreaterThanOrEqual(6.9)
      expect(daysDiff).toBeLessThanOrEqual(7.1)
    })

    test('parses minutes (30m)', () => {
      const result = parseSinceDuration('30m')
      expect(result).toBeInstanceOf(Date)
      const minutesDiff = (Date.now() - result.getTime()) / (1000 * 60)
      expect(minutesDiff).toBeGreaterThanOrEqual(29.9)
      expect(minutesDiff).toBeLessThanOrEqual(30.1)
    })

    test('parses weeks (2w)', () => {
      const result = parseSinceDuration('2w')
      expect(result).toBeInstanceOf(Date)
      const daysDiff = (Date.now() - result.getTime()) / (1000 * 60 * 60 * 24)
      expect(daysDiff).toBeGreaterThanOrEqual(13.9)
      expect(daysDiff).toBeLessThanOrEqual(14.1)
    })

    test('throws on invalid duration format', () => {
      expect(() => parseSinceDuration('invalid')).toThrow('Invalid duration format')
    })

    test('throws on negative duration', () => {
      expect(() => parseSinceDuration('-5h')).toThrow('Invalid duration format')
    })
  })

  describe('git-based diff', () => {
    test('detects modified markdown files', async () => {
      // Create initial file
      const filePath = join(testVaultPath, 'note.md')
      await writeFile(filePath, '# Original content')

      // Initialize git repo
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      // Initial commit
      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Initial commit'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      // Modify file
      await writeFile(filePath, '# Modified content')

      const { exited: addModifiedExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addModifiedExited

      const { exited: commitModifiedExited } = Bun.spawn(['git', 'commit', '-m', 'Modified note'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitModifiedExited

      // Get diff since 1 hour ago
      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.method).toBe('git')
      expect(result.changes.modified).toHaveLength(1)
      expect(result.changes.modified[0].path).toBe('note.md')
      expect(result.summary.totalModified).toBe(1)
    })

    test('detects created markdown files', async () => {
      // Initialize git repo
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      // Initial commit with readme
      await writeFile(join(testVaultPath, 'README.md'), '# Vault')
      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Initial'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      // Create new file
      const newFilePath = join(testVaultPath, 'new-note.md')
      await writeFile(newFilePath, '# New Note')

      const { exited: addNewExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addNewExited

      const { exited: commitNewExited } = Bun.spawn(['git', 'commit', '-m', 'Add new note'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitNewExited

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.method).toBe('git')
      // Both files were created within last hour, but we care about new-note.md
      expect(result.changes.created.length).toBeGreaterThanOrEqual(1)
      const newNote = result.changes.created.find((f) => f.path === 'new-note.md')
      expect(newNote).toBeDefined()
      expect(result.summary.totalCreated).toBeGreaterThanOrEqual(1)
    })

    test('detects deleted markdown files', async () => {
      const filePath = join(testVaultPath, 'to-delete.md')
      await writeFile(filePath, '# Will be deleted')

      // Initialize git and commit
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Initial'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      // Delete file
      await rm(filePath)

      const { exited: addDeletedExited } = Bun.spawn(['git', 'add', '-A'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addDeletedExited

      const { exited: commitDeletedExited } = Bun.spawn(['git', 'commit', '-m', 'Delete note'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitDeletedExited

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.method).toBe('git')
      expect(result.changes.deleted).toHaveLength(1)
      expect(result.changes.deleted[0]).toBe('to-delete.md')
      expect(result.summary.totalDeleted).toBe(1)
    })

    test('includes content when requested', async () => {
      const filePath = join(testVaultPath, 'note.md')
      const content = '# Test Note\n\nThis is test content.'
      await writeFile(filePath, content)

      // Initialize git and commit
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Add note'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: true,
      })

      expect(result.changes.created).toHaveLength(1)
      expect(result.changes.created[0].content).toBe(content)
    })

    test('excludes files matching exclude patterns', async () => {
      // Create files
      await writeFile(join(testVaultPath, 'keep.md'), '# Keep')
      await mkdir(join(testVaultPath, 'templates'), { recursive: true })
      await writeFile(join(testVaultPath, 'templates', 'template.md'), '# Template')
      await mkdir(join(testVaultPath, '.obsidian'), { recursive: true })
      await writeFile(join(testVaultPath, '.obsidian', 'config.md'), '# Config')

      // Initialize git and commit
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Add files'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
        excludePatterns: ['templates/**', '.obsidian/**'],
      })

      expect(result.changes.created).toHaveLength(1)
      expect(result.changes.created[0].path).toBe('keep.md')
    })

    test('only includes .md files', async () => {
      await writeFile(join(testVaultPath, 'note.md'), '# Note')
      await writeFile(join(testVaultPath, 'README.txt'), 'Text file')
      await writeFile(join(testVaultPath, 'data.json'), '{}')

      // Initialize git and commit
      const { exited: initExited } = Bun.spawn(['git', 'init'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await initExited

      const { exited: configExited } = Bun.spawn(
        ['git', 'config', 'user.email', 'test@example.com'],
        { cwd: testVaultPath, stdout: 'ignore', stderr: 'ignore' }
      )
      await configExited

      const { exited: configNameExited } = Bun.spawn(['git', 'config', 'user.name', 'Test User'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await configNameExited

      const { exited: addExited } = Bun.spawn(['git', 'add', '.'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await addExited

      const { exited: commitExited } = Bun.spawn(['git', 'commit', '-m', 'Add files'], {
        cwd: testVaultPath,
        stdout: 'ignore',
        stderr: 'ignore',
      })
      await commitExited

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.changes.created).toHaveLength(1)
      expect(result.changes.created[0].path).toBe('note.md')
    })
  })

  describe('mtime fallback', () => {
    test('falls back to mtime when git not available', async () => {
      // Create file without git repo
      const filePath = join(testVaultPath, 'note.md')
      await writeFile(filePath, '# Note')

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.method).toBe('mtime')
      // File was just created, so it should be detected
      expect(result.changes.created.length + result.changes.modified.length).toBeGreaterThan(0)
    })

    test('uses mtime to detect recent changes', async () => {
      // Create file
      const filePath = join(testVaultPath, 'recent.md')
      await writeFile(filePath, '# Recent note')

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      expect(result.method).toBe('mtime')
      expect(result.changes.created.length + result.changes.modified.length).toBe(1)
    })
  })

  describe('state tracking', () => {
    test('stores last run timestamp', async () => {
      const filePath = join(testVaultPath, 'note.md')
      await writeFile(filePath, '# Note')

      await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: '1h',
        includeContent: false,
      })

      // Check that state file was created
      const stateFile = join(cacheDir, 'state', 'last-diff-timestamp.json')
      const stateContent = await Bun.file(stateFile).text()
      const state = JSON.parse(stateContent)

      expect(state).toHaveProperty('timestamp')
      expect(new Date(state.timestamp).getTime()).toBeGreaterThan(0)
    })

    test('uses stored timestamp when since not provided', async () => {
      const stateFile = join(cacheDir, 'state', 'last-diff-timestamp.json')
      const storedTimestamp = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() // 2 hours ago

      await writeFile(stateFile, JSON.stringify({ timestamp: storedTimestamp }))

      const filePath = join(testVaultPath, 'note.md')
      await writeFile(filePath, '# Note')

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        includeContent: false,
      })

      // Should use the stored timestamp
      expect(result.since).toBe(storedTimestamp)
    })
  })

  describe('ISO 8601 timestamp parsing', () => {
    test('accepts ISO 8601 timestamp for since', async () => {
      const timestamp = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

      const result = await getVaultDiff({
        vaultPath: testVaultPath,
        cacheDir,
        since: timestamp,
        includeContent: false,
      })

      expect(result.since).toBe(timestamp)
    })
  })
})
