/**
 * Get Daily Note Tool
 *
 * Reads daily note content for a specified date, creating the note from template if missing.
 */

import { readFile, writeFile, stat, mkdir } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { resolvePattern } from '../config'
import type { DailyNoteResult, ObsidianConfig } from '../types'

export interface GetDailyNoteOptions {
  /** Date for daily note (ISO 8601 or Date object). Defaults to today. */
  date?: string | Date
  /** Create note if it does not exist (default: true) */
  createIfMissing?: boolean
  /** Template content for new note (optional) */
  createTemplate?: string
  /** Only return content from specific section (optional) */
  section?: string
  /** Maximum characters to return (default: 10000). Use to limit response size for large notes. */
  maxLength?: number
}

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
 * Extract section content from markdown
 *
 * @param content - Full markdown content
 * @param sectionName - Section heading to extract (without ##)
 * @returns Section content (without heading) or null if not found
 */
function extractSection(content: string, sectionName: string): string | null {
  const lines = content.split('\n')
  const sectionRegex = new RegExp(
    `^##\\s+${sectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
    'i'
  )

  let inSection = false
  const sectionLines: string[] = []

  for (const line of lines) {
    // Check if we're entering the target section
    if (sectionRegex.test(line)) {
      inSection = true
      continue
    }

    // Check if we've hit another section heading (end of our section)
    if (inSection && /^##\s+/.test(line)) {
      break
    }

    // Collect lines if we're in the section
    if (inSection) {
      sectionLines.push(line)
    }
  }

  if (!inSection) {
    return null
  }

  return sectionLines.join('\n').trim()
}

/**
 * Get daily note content for specified date
 *
 * @param config - Obsidian configuration
 * @param options - Get daily note options
 * @returns Daily note result with content and metadata
 */
/** Default max content length */
const DEFAULT_MAX_LENGTH = 10000

export async function getDailyNote(
  config: ObsidianConfig,
  options: GetDailyNoteOptions = {}
): Promise<DailyNoteResult> {
  const {
    date: dateInput,
    createIfMissing = true,
    createTemplate,
    section,
    maxLength = DEFAULT_MAX_LENGTH,
  } = options

  // Parse and resolve date
  const date = parseDate(dateInput)
  const pattern = config.dailyNotePattern || '10 - Daily Notes/YYYY-MM-DD.md'
  const relativePath = resolvePattern(pattern, date, config.timezone)
  const absolutePath = resolve(config.vaultPath, relativePath)

  // Check if file exists
  let exists = true
  let created = false
  let fileStats: { mtime: Date; size: number } | null = null

  try {
    const stats = await stat(absolutePath)
    fileStats = {
      mtime: stats.mtime,
      size: stats.size,
    }
  } catch (error) {
    // File doesn't exist
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
    exists = false
  }

  // Create file if missing and requested
  let content = ''
  if (!exists) {
    if (createIfMissing) {
      // Create directory if needed
      await mkdir(dirname(absolutePath), { recursive: true })

      // Use template or empty content
      content = createTemplate || ''

      // Write file
      await writeFile(absolutePath, content, 'utf-8')
      created = true

      // Get stats after creation
      const stats = await stat(absolutePath)
      fileStats = {
        mtime: stats.mtime,
        size: stats.size,
      }
    } else {
      // Return result indicating file doesn't exist
      return {
        success: true,
        path: relativePath,
        exists: false,
        created: false,
        content: '',
        metadata: {
          created: new Date().toISOString(),
          modified: new Date().toISOString(),
          size: 0,
        },
      }
    }
  } else {
    // Read existing file
    content = await readFile(absolutePath, 'utf-8')
  }

  // Extract section if requested
  let finalContent = content
  if (section) {
    const sectionContent = extractSection(content, section)
    finalContent = sectionContent ?? ''
  }

  // Truncate if needed
  const truncated = finalContent.length > maxLength
  const returnedContent = truncated
    ? `${finalContent.slice(0, maxLength)}\n... [truncated, ${finalContent.length - maxLength} more chars]`
    : finalContent

  return {
    success: true,
    path: relativePath,
    exists: exists || created,
    created,
    content: returnedContent,
    truncated,
    originalLength: finalContent.length,
    metadata: {
      created: fileStats?.mtime.toISOString() || new Date().toISOString(),
      modified: fileStats?.mtime.toISOString() || new Date().toISOString(),
      size: fileStats?.size || 0,
    },
  }
}
