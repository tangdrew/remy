/**
 * Inject Digest Tool
 *
 * Writes digest content to a daily note section with markers.
 * Creates file/section if missing, updates if exists.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { resolvePattern } from '../config'
import type { InjectDigestResult, ObsidianConfig } from '../types'

export interface InjectDigestOptions {
  /** Date for daily note (ISO 8601 or Date object). Defaults to today. */
  date?: string | Date
  /** Section heading to write under (default: "Agent Digest") */
  section?: string
  /** Markdown content to inject */
  content: string
  /** How to handle existing section content (default: replace) */
  mode?: 'replace' | 'append' | 'prepend'
  /** Where to place the section if creating new (default: bottom) */
  position?: 'top' | 'bottom'
  /** Template content for new daily note (optional) */
  createTemplate?: string
}

// Using HTML comments which are invisible in Obsidian's reading view
// Unlike %% comments, HTML comments work reliably across all Obsidian themes
const DIGEST_BEGIN = '<!-- digest:begin -->'
const DIGEST_END = '<!-- digest:end -->'

/**
 * Parse date from string or Date object
 */
function parseDate(date?: string | Date): Date {
  if (!date) return new Date()
  if (date instanceof Date) return date
  if (date === 'today') return new Date()

  // Try parsing ISO 8601 date
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date: ${date}`)
  }
  return parsed
}

/**
 * Parse frontmatter from markdown content
 *
 * @param content - Markdown content
 * @returns { frontmatter, body } - Parsed frontmatter and remaining body
 */
function parseFrontmatter(content: string): { frontmatter: string | null; body: string } {
  const lines = content.split('\n')

  // Check if content starts with frontmatter delimiter
  if (lines[0] !== '---') {
    return { frontmatter: null, body: content }
  }

  // Find closing delimiter
  let endIndex = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      endIndex = i
      break
    }
  }

  if (endIndex === -1) {
    // No closing delimiter found - treat as regular content
    return { frontmatter: null, body: content }
  }

  // Extract frontmatter and body
  const frontmatter = lines.slice(1, endIndex).join('\n')
  const body = lines.slice(endIndex + 1).join('\n')

  return { frontmatter, body }
}

/**
 * Strip all digest markers from content
 *
 * @param content - Markdown content
 * @returns Content with all digests removed
 */
function stripDigests(content: string): string {
  // Match both old %% style and new HTML comment style markers
  const oldStyleRegex = /%%BEGIN DIGEST%%[\s\S]*?%%END DIGEST%%\n*/g
  const newStyleRegex = /<!-- digest:begin -->[\s\S]*?<!-- digest:end -->\n*/g
  return content.replace(oldStyleRegex, '').replace(newStyleRegex, '')
}

/**
 * Find section in markdown content
 *
 * @param content - Markdown content
 * @param sectionName - Section heading to find (without ##)
 * @returns { startLine, endLine, content } or null if not found
 */
function findSection(
  content: string,
  sectionName: string
): { startLine: number; endLine: number; content: string } | null {
  const lines = content.split('\n')
  const sectionRegex = new RegExp(
    `^##\\s+${sectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
    'i'
  )

  let startLine = -1
  let endLine = lines.length
  let inDigest = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Track digest markers to skip ## headings inside digests
    if (line.trim() === DIGEST_BEGIN) {
      inDigest = true
      continue
    }
    if (line.trim() === DIGEST_END) {
      inDigest = false
      continue
    }

    // Found section heading
    if (sectionRegex.test(line)) {
      startLine = i
      continue
    }

    // Found next section heading (if we're already in our section)
    // But ignore ## headings inside digest markers
    if (startLine !== -1 && !inDigest && /^##\s+/.test(line)) {
      endLine = i
      break
    }
  }

  if (startLine === -1) {
    return null
  }

  const sectionContent = lines.slice(startLine + 1, endLine).join('\n')
  return { startLine, endLine, content: sectionContent }
}

/**
 * Inject digest content into section
 *
 * @param sectionContent - Existing section content
 * @param digestContent - New digest content to inject
 * @param mode - Injection mode (replace/append/prepend)
 * @returns Updated section content
 */
function injectIntoSection(
  sectionContent: string,
  digestContent: string,
  mode: 'replace' | 'append' | 'prepend'
): string {
  // Wrap content in digest markers
  const wrappedDigest = `${DIGEST_BEGIN}\n${digestContent}\n${DIGEST_END}`

  // Strip existing digests from section
  const cleanedSection = stripDigests(sectionContent).trim()

  // Apply mode
  switch (mode) {
    case 'replace':
      // Replace entire section with digest
      return wrappedDigest

    case 'append':
      // Add digest after existing content
      if (cleanedSection) {
        return `${cleanedSection}\n\n${wrappedDigest}`
      }
      return wrappedDigest

    case 'prepend':
      // Add digest before existing content
      if (cleanedSection) {
        return `${wrappedDigest}\n\n${cleanedSection}`
      }
      return wrappedDigest

    default:
      throw new Error(`Invalid mode: ${mode}`)
  }
}

/**
 * Inject digest content into daily note
 *
 * @param config - Obsidian configuration
 * @param options - Inject digest options
 * @returns Injection result with metadata
 */
export async function injectDigest(
  config: ObsidianConfig,
  options: InjectDigestOptions
): Promise<InjectDigestResult> {
  const {
    date: dateInput,
    section: sectionInput,
    content,
    mode = 'replace',
    position = 'bottom',
    createTemplate,
  } = options

  // Use default section if not provided or empty
  const section = sectionInput?.trim() || 'Agent Digest'

  if (!content || typeof content !== 'string') {
    const receivedType =
      content === null ? 'null' : content === undefined ? 'undefined' : typeof content
    const receivedKeys = options ? Object.keys(options).join(', ') : 'no options'
    // Log the actual content value for debugging
    const contentPreview =
      content === undefined
        ? 'undefined'
        : content === null
          ? 'null'
          : typeof content === 'string'
            ? `"${content.slice(0, 50)}${content.length > 50 ? '...' : ''}"`
            : JSON.stringify(content)?.slice(0, 100)
    throw new Error(
      `content is required and must be a string (received ${receivedType}, value: ${contentPreview}, options keys: [${receivedKeys}])`
    )
  }

  // Parse and resolve date
  const date = parseDate(dateInput)
  const pattern = config.dailyNotePattern || '10 - Daily Notes/YYYY-MM-DD.md'
  const relativePath = resolvePattern(pattern, date, config.timezone)
  const absolutePath = resolve(config.vaultPath, relativePath)

  // Read existing file or use template/empty
  let existingContent = ''
  let fileCreated = false

  try {
    existingContent = await readFile(absolutePath, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      // File doesn't exist - use template or empty
      existingContent = createTemplate || ''
      fileCreated = true
    } else {
      throw error
    }
  }

  // Parse frontmatter
  const { frontmatter, body } = parseFrontmatter(existingContent)

  // Find section in body
  const sectionResult = findSection(body, section)
  let sectionCreated = false
  let updatedBody = ''

  if (!sectionResult) {
    // Section doesn't exist - create it
    sectionCreated = true

    // Inject digest into new section
    const sectionContent = injectIntoSection('', content, mode)
    const newSection = `## ${section}\n${sectionContent}`

    // Position the section
    const trimmedBody = body.trim()
    if (!trimmedBody) {
      updatedBody = `${newSection}\n`
    } else if (position === 'top') {
      // Insert after any title (# heading) at the start
      const lines = trimmedBody.split('\n')
      let insertAfter = 0

      // Skip past the title if present (first # heading)
      if (lines[0]?.startsWith('# ')) {
        insertAfter = 1
        // Also skip any blank lines after title
        while (insertAfter < lines.length && lines[insertAfter].trim() === '') {
          insertAfter++
        }
      }

      const before = lines.slice(0, insertAfter).join('\n')
      const after = lines.slice(insertAfter).join('\n')

      if (before) {
        updatedBody = `${before}\n\n${newSection}\n\n${after}\n`
      } else {
        updatedBody = `${newSection}\n\n${after}\n`
      }
    } else {
      // Bottom position (default)
      updatedBody = `${trimmedBody}\n\n${newSection}\n`
    }
  } else {
    // Section exists - update it
    const { startLine, endLine, content: oldSectionContent } = sectionResult
    const lines = body.split('\n')

    // Inject digest into section
    const newSectionContent = injectIntoSection(oldSectionContent, content, mode)

    // Reconstruct body with updated section
    const beforeSection = lines.slice(0, startLine + 1).join('\n')
    const afterSection = lines.slice(endLine).join('\n')

    updatedBody = `${beforeSection}\n${newSectionContent}\n${afterSection}`
  }

  // Reconstruct full content
  const parts: string[] = []
  if (frontmatter) {
    parts.push('---')
    parts.push(frontmatter)
    parts.push('---')
  }
  parts.push(updatedBody.trim())

  const finalContent = parts.join('\n') + '\n'

  // Create directory if needed
  await mkdir(dirname(absolutePath), { recursive: true })

  // Write file
  await writeFile(absolutePath, finalContent, 'utf-8')

  // Extract preview (first 200 chars of section)
  const wrappedDigest = `${DIGEST_BEGIN}\n${content}\n${DIGEST_END}`
  const preview = wrappedDigest.slice(0, 200)

  return {
    success: true,
    path: relativePath,
    created: fileCreated,
    sectionCreated,
    mode,
    bytesWritten: Buffer.byteLength(finalContent, 'utf-8'),
    preview,
  }
}
