/**
 * Suggest Backlinks Tool
 *
 * Analyzes content for link opportunities by finding mentions of existing notes.
 * Uses cached note index for performance.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { Glob } from 'bun'
import type { BacklinkSuggestion, BacklinkSuggestionsResult, ObsidianConfig } from '../types'

/**
 * Note index entry
 */
interface NoteEntry {
  path: string // Vault-relative path
  title: string // Note title (from H1 or filename)
  content: string // Note content for context extraction
}

/**
 * Note index structure
 */
interface NoteIndex {
  notes: NoteEntry[]
  lastIndexed: string // ISO 8601 timestamp
}

/**
 * Cache validity duration (1 hour)
 */
const CACHE_VALIDITY_MS = 60 * 60 * 1000

/**
 * Build or retrieve cached note index
 *
 * @param config - Obsidian configuration
 * @returns Note index
 */
export async function buildNoteIndex(config: ObsidianConfig): Promise<NoteIndex> {
  const cacheDir = join(config.vaultPath, config.cacheDir || '.obsidian-agent-cache', 'indices')
  const cacheFile = join(cacheDir, 'backlink-index.json')

  // Try to load cached index
  try {
    const cached = await Bun.file(cacheFile).json()
    const age = Date.now() - new Date(cached.lastIndexed).getTime()

    // If cache is fresh (less than 1 hour old), use it
    if (age < CACHE_VALIDITY_MS) {
      return cached as NoteIndex
    }
  } catch {
    // Cache doesn't exist or is invalid, rebuild
  }

  // Build fresh index
  const notes: NoteEntry[] = []
  const glob = new Glob('**/*.md')

  for await (const filePath of glob.scan(config.vaultPath)) {
    // Skip cache directory
    if (filePath.startsWith(config.cacheDir || '.obsidian-agent-cache')) {
      continue
    }

    const fullPath = join(config.vaultPath, filePath)
    const content = await readFile(fullPath, 'utf-8')

    // Extract title from H1 or use filename
    let title = basename(filePath, '.md')
    const h1Match = content.match(/^#\s+(.+)$/m)
    if (h1Match) {
      title = h1Match[1].trim()
    }

    notes.push({
      path: filePath,
      title,
      content,
    })
  }

  const index: NoteIndex = {
    notes,
    lastIndexed: new Date().toISOString(),
  }

  // Cache to disk
  await mkdir(cacheDir, { recursive: true })
  await writeFile(cacheFile, JSON.stringify(index, null, 2))

  return index
}

/**
 * Extract existing wikilinks from content
 *
 * @param content - Markdown content
 * @returns Array of wikilinks found
 */
function extractExistingLinks(content: string): string[] {
  const wikilinkRegex = /\[\[([^\]]+)\]\]/g
  const links: string[] = []

  let match: RegExpExecArray | null = null
  // biome-ignore lint/suspicious/noAssignInExpressions: Standard regex exec pattern
  while ((match = wikilinkRegex.exec(content)) !== null) {
    links.push(`[[${match[1]}]]`)
  }

  return links
}

/**
 * Extract note path from wikilink
 *
 * Handles formats:
 * - [[note]]
 * - [[path/note]]
 * - [[note|alias]]
 * - [[note#heading]]
 *
 * @param wikilink - Full wikilink string
 * @returns Normalized note path
 */
function extractNotePathFromLink(wikilink: string): string {
  // Remove [[ and ]]
  let inner = wikilink.slice(2, -2)

  // Remove alias (after |)
  const pipeIndex = inner.indexOf('|')
  if (pipeIndex !== -1) {
    inner = inner.slice(0, pipeIndex)
  }

  // Remove heading (after #)
  const hashIndex = inner.indexOf('#')
  if (hashIndex !== -1) {
    inner = inner.slice(0, hashIndex)
  }

  return inner.trim()
}

/**
 * Find all mentions of a term in content (case-insensitive)
 *
 * @param content - Content to search
 * @param term - Term to find
 * @returns Number of matches
 */
function countMentions(content: string, term: string): number {
  const regex = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi')
  const matches = content.match(regex)
  return matches ? matches.length : 0
}

/**
 * Escape special regex characters
 *
 * @param str - String to escape
 * @returns Escaped string
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Extract context snippet from note content
 *
 * @param content - Note content
 * @param maxLength - Maximum snippet length
 * @returns Context snippet
 */
function extractContext(content: string, maxLength: number = 150): string {
  // Remove markdown heading
  const withoutHeading = content.replace(/^#\s+.+$/m, '').trim()

  // Take first paragraph or up to maxLength chars
  const paragraphEnd = withoutHeading.indexOf('\n\n')
  const snippet =
    paragraphEnd !== -1 && paragraphEnd < maxLength
      ? withoutHeading.slice(0, paragraphEnd)
      : withoutHeading.slice(0, maxLength)

  return snippet.trim() + (snippet.length < withoutHeading.length ? '...' : '')
}

/**
 * Suggest backlinks for content
 *
 * @param config - Obsidian configuration
 * @param args - Tool arguments
 * @returns Backlink suggestions result
 */
export async function suggestBacklinks(
  config: ObsidianConfig,
  args: {
    content: string
    file?: string
    maxSuggestions?: number
    minRelevance?: number
    excludeExisting?: boolean
  }
): Promise<BacklinkSuggestionsResult> {
  const { content, file, maxSuggestions = 10, minRelevance = 0.3, excludeExisting = true } = args

  if (content === undefined || content === null || typeof content !== 'string') {
    const receivedType = content === null ? 'null' : typeof content
    const receivedKeys = args ? Object.keys(args).join(', ') : 'no args'
    throw new Error(
      `content is required and must be a string (received ${receivedType}, args keys: [${receivedKeys}])`
    )
  }

  // Build note index
  const index = await buildNoteIndex(config)

  // Extract existing wikilinks
  const existingLinks = extractExistingLinks(content)

  // Get note paths that are already linked
  const linkedNotePaths = new Set<string>()
  if (excludeExisting) {
    for (const link of existingLinks) {
      const notePath = extractNotePathFromLink(link)
      // Normalize path (handle both with and without .md extension)
      const normalized = notePath.endsWith('.md') ? notePath : `${notePath}.md`
      linkedNotePaths.add(notePath)
      linkedNotePaths.add(normalized)
    }
  }

  // Find mentions and score
  const suggestions: BacklinkSuggestion[] = []
  let maxMentions = 0

  for (const note of index.notes) {
    // Skip self-links
    if (file && note.path === file) {
      continue
    }

    // Skip already-linked notes
    if (excludeExisting && linkedNotePaths.has(note.path)) {
      continue
    }
    if (excludeExisting && linkedNotePaths.has(note.path.replace(/\.md$/, ''))) {
      continue
    }

    // Count mentions of note title in content
    const mentions = countMentions(content, note.title)

    if (mentions > 0) {
      maxMentions = Math.max(maxMentions, mentions)

      suggestions.push({
        notePath: note.path,
        noteTitle: note.title,
        wikilink: `[[${note.path.replace(/\.md$/, '')}]]`,
        relevance: 0, // Will be calculated after we know maxMentions
        matchedTerms: [note.title],
        context: extractContext(note.content),
      })
    }
  }

  // Calculate normalized relevance scores (0-1 range)
  for (const suggestion of suggestions) {
    const mentions = countMentions(content, suggestion.noteTitle)
    suggestion.relevance = maxMentions > 0 ? mentions / maxMentions : 0
  }

  // Filter by minimum relevance
  const filtered = suggestions.filter((s) => s.relevance >= minRelevance)

  // Sort by relevance (highest first)
  filtered.sort((a, b) => b.relevance - a.relevance)

  // Limit results
  const limited = filtered.slice(0, maxSuggestions)

  return {
    suggestions: limited,
    existingLinks,
    indexStats: {
      totalNotes: index.notes.length,
      totalAliases: 0, // Aliases not implemented yet
      lastIndexed: index.lastIndexed,
    },
  }
}
