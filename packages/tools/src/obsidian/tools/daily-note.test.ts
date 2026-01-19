/**
 * Daily Note Tools Tests
 *
 * Tests for get-daily-note and inject-digest tools
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ObsidianConfig } from '../types'
import { getDailyNote } from './get-daily-note'
import { injectDigest } from './inject-digest'

describe('getDailyNote', () => {
  let vaultPath: string
  let config: ObsidianConfig

  beforeEach(async () => {
    // Create temporary vault directory
    vaultPath = await mkdtemp(join(tmpdir(), 'obsidian-test-'))
    config = {
      vaultPath,
      dailyNotePattern: '10 - Daily Notes/YYYY-MM-DD.md',
      timezone: 'UTC', // Use UTC to avoid timezone offset issues with Date parsing
      enableGit: false,
      cacheDir: '.cache',
    }
  })

  afterEach(async () => {
    // Clean up temp directory
    await rm(vaultPath, { recursive: true, force: true })
  })

  describe('creating daily notes', () => {
    test('creates new daily note if missing', async () => {
      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        createIfMissing: true,
      })

      expect(result.success).toBe(true)
      expect(result.path).toBe('10 - Daily Notes/2024-01-15.md')
      expect(result.exists).toBe(true)
      expect(result.created).toBe(true)
      expect(result.content).toBe('')

      // Verify file was created
      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')
      expect(fileContent).toBe('')
    })

    test('creates daily note with template', async () => {
      const template = '# Daily Note for {{date}}\n\n## Tasks\n\n## Notes\n'

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        createIfMissing: true,
        createTemplate: template,
      })

      expect(result.success).toBe(true)
      expect(result.created).toBe(true)
      expect(result.content).toBe(template)
    })

    test('returns empty result if file missing and createIfMissing=false', async () => {
      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        createIfMissing: false,
      })

      expect(result.success).toBe(true)
      expect(result.exists).toBe(false)
      expect(result.created).toBe(false)
      expect(result.content).toBe('')
    })

    test('defaults to today if no date provided', async () => {
      const today = new Date()
      const year = today.getFullYear()
      const month = String(today.getMonth() + 1).padStart(2, '0')
      const day = String(today.getDate()).padStart(2, '0')

      const result = await getDailyNote(config, {
        createIfMissing: true,
      })

      expect(result.success).toBe(true)
      expect(result.path).toBe(`10 - Daily Notes/${year}-${month}-${day}.md`)
    })

    test('accepts "today" as date string', async () => {
      const result = await getDailyNote(config, {
        date: 'today',
        createIfMissing: false,
      })

      expect(result.success).toBe(true)
    })
  })

  describe('reading existing notes', () => {
    test('reads existing daily note', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '# My Daily Note\n\nSome content here', 'utf-8')

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
      })

      expect(result.success).toBe(true)
      expect(result.exists).toBe(true)
      expect(result.created).toBe(false)
      expect(result.content).toBe('# My Daily Note\n\nSome content here')
    })

    test('includes metadata for existing note', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, 'Test content', 'utf-8')

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
      })

      expect(result.metadata.size).toBeGreaterThan(0)
      expect(result.metadata.created).toBeTruthy()
      expect(result.metadata.modified).toBeTruthy()
    })
  })

  describe('section extraction', () => {
    test('extracts specific section from note', async () => {
      const content = `# Daily Note

## Tasks
- [ ] Task 1
- [ ] Task 2

## Notes
Some notes here`

      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, content, 'utf-8')

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        section: 'Tasks',
      })

      expect(result.success).toBe(true)
      expect(result.content).toBe('- [ ] Task 1\n- [ ] Task 2')
    })

    test('returns empty string if section not found', async () => {
      const content = '# Daily Note\n\n## Tasks\nSome tasks'

      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, content, 'utf-8')

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        section: 'Notes',
      })

      expect(result.success).toBe(true)
      expect(result.content).toBe('')
    })

    test('section extraction is case-insensitive', async () => {
      const content = '# Daily Note\n\n## Tasks\nSome tasks'

      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, content, 'utf-8')

      const result = await getDailyNote(config, {
        date: new Date('2024-01-15'),
        section: 'tasks',
      })

      expect(result.success).toBe(true)
      expect(result.content).toBe('Some tasks')
    })
  })
})

describe('injectDigest', () => {
  let vaultPath: string
  let config: ObsidianConfig

  beforeEach(async () => {
    // Create temporary vault directory
    vaultPath = await mkdtemp(join(tmpdir(), 'obsidian-test-'))
    config = {
      vaultPath,
      dailyNotePattern: '10 - Daily Notes/YYYY-MM-DD.md',
      timezone: 'UTC', // Use UTC to avoid timezone offset issues with Date parsing
      enableGit: false,
      cacheDir: '.cache',
    }
  })

  afterEach(async () => {
    // Clean up temp directory
    await rm(vaultPath, { recursive: true, force: true })
  })

  describe('basic injection', () => {
    test('creates new file with digest', async () => {
      const digestContent = 'Test digest content'

      const result = await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: digestContent,
        mode: 'replace',
      })

      expect(result.success).toBe(true)
      expect(result.created).toBe(true)
      expect(result.sectionCreated).toBe(true)
      expect(result.path).toBe('10 - Daily Notes/2024-01-15.md')

      // Verify file content
      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')
      expect(fileContent).toContain('## Agent Digest')
      expect(fileContent).toContain('<!-- digest:begin -->')
      expect(fileContent).toContain('Test digest content')
      expect(fileContent).toContain('<!-- digest:end -->')
    })

    test('creates file from template if missing', async () => {
      const template = '# Daily Note\n\n## Tasks\n'
      const digestContent = 'Digest content'

      const result = await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: digestContent,
        createTemplate: template,
      })

      expect(result.success).toBe(true)
      expect(result.created).toBe(true)

      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')
      expect(fileContent).toContain('# Daily Note')
      expect(fileContent).toContain('## Tasks')
      expect(fileContent).toContain('## Agent Digest')
    })
  })

  describe('digest markers', () => {
    test('wraps content in digest markers', async () => {
      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Test',
        content: 'Content',
      })

      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')

      expect(fileContent).toMatch(/<!-- digest:begin -->\nContent\n<!-- digest:end -->/)
    })

    test('removes existing digest when injecting (idempotent)', async () => {
      // First injection
      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Test',
        content: 'Old digest',
      })

      // Second injection (should replace)
      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Test',
        content: 'New digest',
      })

      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')

      expect(fileContent).toContain('New digest')
      expect(fileContent).not.toContain('Old digest')

      // Verify only one digest marker pair
      const beginCount = (fileContent.match(/<!-- digest:begin -->/g) || []).length
      const endCount = (fileContent.match(/<!-- digest:end -->/g) || []).length
      expect(beginCount).toBe(1)
      expect(endCount).toBe(1)
    })
  })

  describe('injection modes', () => {
    test('replace mode replaces section content', async () => {
      // Create note with existing section
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(
        notePath,
        '## Agent Digest\nExisting content\n\n## Other\nOther content',
        'utf-8'
      )

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'New content',
        mode: 'replace',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      expect(fileContent).toContain('<!-- digest:begin -->')
      expect(fileContent).toContain('New content')
      expect(fileContent).toContain('<!-- digest:end -->')
      expect(fileContent).not.toContain('Existing content')
      expect(fileContent).toContain('## Other')
    })

    test('append mode adds digest after existing content', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '## Agent Digest\nExisting content\n', 'utf-8')

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'Appended content',
        mode: 'append',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      const lines = fileContent.split('\n')

      // Check order: existing content comes before digest
      const existingIndex = lines.findIndex((l) => l.includes('Existing content'))
      const digestIndex = lines.findIndex((l) => l.includes('<!-- digest:begin -->'))

      expect(existingIndex).toBeGreaterThan(-1)
      expect(digestIndex).toBeGreaterThan(-1)
      expect(existingIndex).toBeLessThan(digestIndex)
    })

    test('prepend mode adds digest before existing content', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '## Agent Digest\nExisting content\n', 'utf-8')

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'Prepended content',
        mode: 'prepend',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      const lines = fileContent.split('\n')

      // Check order: digest comes before existing content
      const digestIndex = lines.findIndex((l) => l.includes('<!-- digest:begin -->'))
      const existingIndex = lines.findIndex((l) => l.includes('Existing content'))

      expect(existingIndex).toBeGreaterThan(-1)
      expect(digestIndex).toBeGreaterThan(-1)
      expect(digestIndex).toBeLessThan(existingIndex)
    })
  })

  describe('frontmatter handling', () => {
    test('preserves existing frontmatter', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '---\ntags: [daily-note]\nauthor: John\n---\n\n# Content', 'utf-8')

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'Digest',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      expect(fileContent).toMatch(/^---\ntags: \[daily-note\]\nauthor: John\n---/)
      expect(fileContent).toContain('## Agent Digest')
      expect(fileContent).toContain('# Content')
    })

    test('maintains frontmatter position at top', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(
        notePath,
        '---\ndate: 2024-01-15\n---\n\n## Existing Section\nContent',
        'utf-8'
      )

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'Digest',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      expect(fileContent.startsWith('---\ndate: 2024-01-15\n---')).toBe(true)
    })
  })

  describe('section management', () => {
    test('creates section if it does not exist', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '# Daily Note\n\n## Tasks\nSome tasks', 'utf-8')

      const result = await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'Digest',
      })

      expect(result.sectionCreated).toBe(true)

      const fileContent = await readFile(notePath, 'utf-8')
      expect(fileContent).toContain('## Agent Digest')
      expect(fileContent).toContain('## Tasks')
    })

    test('updates existing section', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(notePath, '## Agent Digest\nOld content', 'utf-8')

      const result = await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: 'New digest',
      })

      expect(result.sectionCreated).toBe(false)
    })

    test('preserves other sections', async () => {
      const notePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      await mkdir(join(vaultPath, '10 - Daily Notes'), { recursive: true })
      await writeFile(
        notePath,
        '## Section 1\nContent 1\n\n## Section 2\nContent 2\n\n## Section 3\nContent 3',
        'utf-8'
      )

      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Section 2',
        content: 'Digest',
      })

      const fileContent = await readFile(notePath, 'utf-8')
      expect(fileContent).toContain('## Section 1')
      expect(fileContent).toContain('Content 1')
      expect(fileContent).toContain('## Section 2')
      expect(fileContent).toContain('## Section 3')
      expect(fileContent).toContain('Content 3')
    })
  })

  describe('edge cases', () => {
    test('handles empty section name gracefully', async () => {
      // Empty section should use default "Agent Digest"
      const result = await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: '',
        content: 'Digest',
      })

      expect(result.success).toBe(true)
      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      const fileContent = await readFile(filePath, 'utf-8')
      expect(fileContent).toContain('## Agent Digest')
    })

    test('handles empty content gracefully', async () => {
      await expect(
        injectDigest(config, {
          date: new Date('2024-01-15'),
          section: 'Test',
          content: '',
        })
      ).rejects.toThrow('content is required')
    })

    test('handles invalid date format', async () => {
      await expect(
        injectDigest(config, {
          date: 'invalid-date',
          section: 'Test',
          content: 'Digest',
        })
      ).rejects.toThrow('Invalid date')
    })
  })

  describe('full workflow', () => {
    test('complete digest injection workflow', async () => {
      // Day 1: Create daily note with digest
      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: '## 📊 Vault Summary\nCreated 3 notes\n\n## ✅ Tasks\n- [x] Complete design',
        createTemplate: '---\ncreated: 2024-01-15\n---\n\n# Daily Note\n',
      })

      const filePath = join(vaultPath, '10 - Daily Notes/2024-01-15.md')
      let fileContent = await readFile(filePath, 'utf-8')

      // Verify structure
      expect(fileContent).toContain('---')
      expect(fileContent).toContain('created: 2024-01-15')
      expect(fileContent).toContain('# Daily Note')
      expect(fileContent).toContain('## Agent Digest')
      expect(fileContent).toContain('<!-- digest:begin -->')
      expect(fileContent).toContain('📊 Vault Summary')

      // Day 2: Update digest (idempotent)
      await injectDigest(config, {
        date: new Date('2024-01-15'),
        section: 'Agent Digest',
        content: '## 📊 Vault Summary\nUpdated summary\n\n## ✅ Tasks\n- [ ] New task',
      })

      fileContent = await readFile(filePath, 'utf-8')

      // Old digest replaced
      expect(fileContent).not.toContain('Created 3 notes')
      expect(fileContent).toContain('Updated summary')

      // Only one digest present
      const digestCount = (fileContent.match(/<!-- digest:begin -->/g) || []).length
      expect(digestCount).toBe(1)
    })
  })
})
