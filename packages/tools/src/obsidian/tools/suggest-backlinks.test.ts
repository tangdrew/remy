import { describe, expect, test, beforeEach, afterEach } from 'bun:test'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { suggestBacklinks, buildNoteIndex } from './suggest-backlinks'
import type { ObsidianConfig } from '../types'

const TEST_VAULT = join(import.meta.dir, '.test-vault-backlinks')
const CACHE_DIR = join(TEST_VAULT, '.test-cache')

describe('suggestBacklinks', () => {
  let config: ObsidianConfig

  beforeEach(async () => {
    // Create test vault structure
    await mkdir(TEST_VAULT, { recursive: true })
    await mkdir(join(TEST_VAULT, 'notes'), { recursive: true })
    await mkdir(CACHE_DIR, { recursive: true })

    // Create sample notes
    await writeFile(
      join(TEST_VAULT, 'notes', 'JavaScript.md'),
      '# JavaScript\n\nA programming language.'
    )
    await writeFile(
      join(TEST_VAULT, 'notes', 'TypeScript.md'),
      '# TypeScript\n\nA typed superset of JavaScript.'
    )
    await writeFile(
      join(TEST_VAULT, 'notes', 'React.md'),
      '# React\n\nA UI library for JavaScript.'
    )
    await writeFile(join(TEST_VAULT, 'Project Ideas.md'), '# Project Ideas\n\nSome ideas.')

    config = {
      vaultPath: TEST_VAULT,
      cacheDir: CACHE_DIR,
      dailyNotePattern: 'YYYY-MM-DD.md',
      timezone: 'America/Los_Angeles',
      enableGit: false,
    }
  })

  afterEach(async () => {
    // Clean up test vault
    await rm(TEST_VAULT, { recursive: true, force: true })
  })

  describe('basic functionality', () => {
    test('finds unlinked mentions of note titles', async () => {
      const content = 'I love working with JavaScript and TypeScript for web development.'
      const result = await suggestBacklinks(config, { content })

      expect(result.suggestions.length).toBeGreaterThan(0)

      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeDefined()
      expect(jsSuggestion?.wikilink).toBe('[[notes/JavaScript]]')
      expect(jsSuggestion?.matchedTerms).toContain('JavaScript')

      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')
      expect(tsSuggestion).toBeDefined()
      expect(tsSuggestion?.wikilink).toBe('[[notes/TypeScript]]')
    })

    test('is case-insensitive for matching', async () => {
      const content = 'I need to learn javascript and TYPESCRIPT.'
      const result = await suggestBacklinks(config, { content })

      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeDefined()
    })

    test('excludes already-linked notes', async () => {
      const content = 'I love [[notes/JavaScript]] and TypeScript.'
      const result = await suggestBacklinks(config, { content, excludeExisting: true })

      expect(result.existingLinks).toContain('[[notes/JavaScript]]')

      // JavaScript should not be suggested since it's already linked
      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeUndefined()

      // TypeScript should still be suggested
      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')
      expect(tsSuggestion).toBeDefined()
    })

    test('includes already-linked notes when excludeExisting is false', async () => {
      const content = 'I love [[notes/JavaScript]] and TypeScript.'
      const result = await suggestBacklinks(config, { content, excludeExisting: false })

      // Both should be suggested
      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeDefined()

      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')
      expect(tsSuggestion).toBeDefined()
    })

    test('respects maxSuggestions limit', async () => {
      const content = 'JavaScript TypeScript React are all great technologies.'
      const result = await suggestBacklinks(config, { content, maxSuggestions: 2 })

      expect(result.suggestions.length).toBeLessThanOrEqual(2)
    })

    test('respects minRelevance threshold', async () => {
      const content = 'JavaScript JavaScript JavaScript TypeScript'
      const result = await suggestBacklinks(config, { content, minRelevance: 0.5 })

      // JavaScript appears 3 times, should have higher relevance than TypeScript
      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeDefined()
      expect(jsSuggestion!.relevance).toBeGreaterThanOrEqual(0.5)
    })
  })

  describe('relevance scoring', () => {
    test('scores by frequency of mentions', async () => {
      const content = 'JavaScript JavaScript JavaScript TypeScript'
      const result = await suggestBacklinks(config, { content })

      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')

      expect(jsSuggestion).toBeDefined()
      expect(tsSuggestion).toBeDefined()

      // JavaScript appears 3 times, TypeScript 1 time
      expect(jsSuggestion!.relevance).toBeGreaterThan(tsSuggestion!.relevance)
    })

    test('normalizes relevance scores to 0-1 range', async () => {
      const content = 'JavaScript TypeScript React'
      const result = await suggestBacklinks(config, { content })

      for (const suggestion of result.suggestions) {
        expect(suggestion.relevance).toBeGreaterThanOrEqual(0)
        expect(suggestion.relevance).toBeLessThanOrEqual(1)
      }
    })
  })

  describe('wikilink extraction', () => {
    test('extracts existing wikilinks from content', async () => {
      const content = 'Check [[notes/JavaScript]] and [[notes/TypeScript|TS]] for more.'
      const result = await suggestBacklinks(config, { content })

      expect(result.existingLinks).toContain('[[notes/JavaScript]]')
      expect(result.existingLinks).toContain('[[notes/TypeScript|TS]]')
    })

    test('handles wikilinks with aliases', async () => {
      const content = 'I use [[notes/TypeScript|TS]] daily.'
      const result = await suggestBacklinks(config, { content, excludeExisting: true })

      expect(result.existingLinks).toContain('[[notes/TypeScript|TS]]')

      // TypeScript should not be suggested since it's linked with alias
      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')
      expect(tsSuggestion).toBeUndefined()
    })

    test('handles wikilinks with headings', async () => {
      const content = 'See [[notes/JavaScript#Functions]].'
      const result = await suggestBacklinks(config, { content, excludeExisting: true })

      expect(result.existingLinks).toContain('[[notes/JavaScript#Functions]]')

      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeUndefined()
    })
  })

  describe('note index building', () => {
    test('builds index of all markdown notes', async () => {
      const index = await buildNoteIndex(config)

      expect(index.notes.length).toBeGreaterThan(0)

      const jsNote = index.notes.find((n) => n.title === 'JavaScript')
      expect(jsNote).toBeDefined()
      expect(jsNote?.path).toBe('notes/JavaScript.md')

      const reactNote = index.notes.find((n) => n.title === 'React')
      expect(reactNote).toBeDefined()
    })

    test('uses filename as title when no H1 found', async () => {
      await writeFile(join(TEST_VAULT, 'No Heading.md'), 'Just content without heading.')
      const index = await buildNoteIndex(config)

      const note = index.notes.find((n) => n.title === 'No Heading')
      expect(note).toBeDefined()
    })

    test('caches index to disk', async () => {
      const index = await buildNoteIndex(config)
      expect(index.notes.length).toBeGreaterThan(0)

      // Cache file is nested under vaultPath/cacheDir/indices/
      const cacheFile = join(TEST_VAULT, config.cacheDir!, 'indices', 'backlink-index.json')
      const fileExists = await Bun.file(cacheFile).exists()
      expect(fileExists).toBe(true)

      const cached = JSON.parse(await Bun.file(cacheFile).text())

      expect(cached.notes).toBeDefined()
      expect(cached.lastIndexed).toBeDefined()
      expect(Array.isArray(cached.notes)).toBe(true)
    })

    test('reuses cached index if fresh', async () => {
      // Build index first time
      const index1 = await buildNoteIndex(config)
      const timestamp1 = index1.lastIndexed

      // Build again immediately
      const index2 = await buildNoteIndex(config)
      const timestamp2 = index2.lastIndexed

      // Timestamp should be the same (cache was used)
      expect(timestamp2).toBe(timestamp1)
    })
  })

  describe('edge cases', () => {
    test('handles empty content', async () => {
      const result = await suggestBacklinks(config, { content: '' })

      expect(result.suggestions.length).toBe(0)
    })

    test('handles content with no matches', async () => {
      const content = 'This content has no note mentions.'
      const result = await suggestBacklinks(config, { content })

      expect(result.suggestions.length).toBe(0)
    })

    test('handles vault with no notes', async () => {
      // Remove all notes
      await rm(join(TEST_VAULT, 'notes'), { recursive: true })
      await rm(join(TEST_VAULT, 'Project Ideas.md'))

      const content = 'JavaScript TypeScript'
      const result = await suggestBacklinks(config, { content })

      expect(result.suggestions.length).toBe(0)
      expect(result.indexStats.totalNotes).toBe(0)
    })

    test('avoids self-links when file parameter provided', async () => {
      const content = 'JavaScript is great.'
      const result = await suggestBacklinks(config, {
        content,
        file: 'notes/JavaScript.md',
      })

      // JavaScript note should not suggest linking to itself
      const jsSuggestion = result.suggestions.find((s) => s.noteTitle === 'JavaScript')
      expect(jsSuggestion).toBeUndefined()
    })

    test('handles multi-word note titles', async () => {
      const content = 'I have some Project Ideas for the weekend.'
      const result = await suggestBacklinks(config, { content })

      const suggestion = result.suggestions.find((s) => s.noteTitle === 'Project Ideas')
      expect(suggestion).toBeDefined()
      expect(suggestion?.matchedTerms).toContain('Project Ideas')
    })
  })

  describe('context extraction', () => {
    test('provides context snippet from target note', async () => {
      const content = 'I love TypeScript.'
      const result = await suggestBacklinks(config, { content })

      const tsSuggestion = result.suggestions.find((s) => s.noteTitle === 'TypeScript')
      expect(tsSuggestion).toBeDefined()
      expect(tsSuggestion?.context).toBeTruthy()
      expect(tsSuggestion?.context.length).toBeGreaterThan(0)
    })
  })

  describe('index statistics', () => {
    test('includes index statistics in result', async () => {
      const content = 'JavaScript'
      const result = await suggestBacklinks(config, { content })

      expect(result.indexStats).toBeDefined()
      expect(result.indexStats.totalNotes).toBeGreaterThan(0)
      expect(result.indexStats.lastIndexed).toBeTruthy()
    })
  })
})
