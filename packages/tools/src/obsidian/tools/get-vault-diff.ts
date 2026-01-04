/**
 * Get Vault Diff Tool
 *
 * Returns vault changes since a timestamp using git or mtime fallback.
 */

import { join, relative } from 'node:path'
import { readdir, stat, readFile, writeFile, mkdir } from 'node:fs/promises'
import { minimatch } from 'minimatch'
import type { VaultDiffResult, FileChange } from '../types'

export interface GetVaultDiffOptions {
  vaultPath: string
  cacheDir: string
  since?: string // ISO 8601 timestamp or duration (e.g., "24h", "7d")
  includeContent?: boolean
  excludePatterns?: string[]
  /** Maximum number of files to return per change category (default: 50) */
  maxFiles?: number
  /** Maximum characters of content to include per file (default: 2000). Only applies if includeContent=true */
  maxContentLength?: number
}

/** Default max files per category */
const DEFAULT_MAX_FILES = 50

/** Default max content length per file */
const DEFAULT_MAX_CONTENT_LENGTH = 2000

/**
 * Get vault changes since a timestamp
 *
 * Uses git if available, falls back to filesystem mtime.
 * Stores last run timestamp for future runs.
 */
export async function getVaultDiff(options: GetVaultDiffOptions): Promise<VaultDiffResult> {
  const {
    vaultPath,
    cacheDir,
    since,
    includeContent = false,
    excludePatterns = [],
    maxFiles = DEFAULT_MAX_FILES,
    maxContentLength = DEFAULT_MAX_CONTENT_LENGTH,
  } = options

  const now = new Date().toISOString()
  const stateFile = join(cacheDir, 'state', 'last-diff-timestamp.json')

  // Determine effective "since" timestamp
  let effectiveSince: string
  if (since) {
    // Parse duration or use ISO timestamp
    if (isDuration(since)) {
      effectiveSince = parseSinceDuration(since).toISOString()
    } else {
      // Validate ISO 8601 timestamp
      const parsed = new Date(since)
      if (isNaN(parsed.getTime())) {
        throw new Error(`Invalid timestamp: ${since}`)
      }
      effectiveSince = since
    }
  } else {
    // Try to read stored timestamp
    try {
      const stateContent = await Bun.file(stateFile).text()
      const state = JSON.parse(stateContent)
      effectiveSince = state.timestamp
    } catch {
      // Default to 24 hours ago if no stored timestamp
      effectiveSince = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    }
  }

  // Check if git is available
  const hasGit = await checkGitAvailable(vaultPath)
  let result: VaultDiffResult

  if (hasGit) {
    result = await getGitDiff(
      vaultPath,
      effectiveSince,
      includeContent,
      excludePatterns,
      maxFiles,
      maxContentLength
    )
  } else {
    result = await getMtimeDiff(
      vaultPath,
      effectiveSince,
      includeContent,
      excludePatterns,
      maxFiles,
      maxContentLength
    )
  }

  // Store current timestamp for next run
  await mkdir(join(cacheDir, 'state'), { recursive: true })
  await writeFile(stateFile, JSON.stringify({ timestamp: now }))

  return {
    ...result,
    timestamp: now,
    since: effectiveSince,
  }
}

/**
 * Parse duration string to Date
 *
 * Supports: 30m, 24h, 7d, 2w
 */
export function parseSinceDuration(duration: string): Date {
  const match = duration.match(/^(\d+)([mhdw])$/)
  if (!match) {
    throw new Error(
      `Invalid duration format: ${duration}. Use format like "24h", "7d", "30m", "2w"`
    )
  }

  const value = parseInt(match[1], 10)
  const unit = match[2]

  if (value <= 0) {
    throw new Error(`Invalid duration format: ${duration}. Value must be positive.`)
  }

  const now = Date.now()
  let ms: number

  switch (unit) {
    case 'm': // minutes
      ms = value * 60 * 1000
      break
    case 'h': // hours
      ms = value * 60 * 60 * 1000
      break
    case 'd': // days
      ms = value * 24 * 60 * 60 * 1000
      break
    case 'w': // weeks
      ms = value * 7 * 24 * 60 * 60 * 1000
      break
    default:
      throw new Error(`Invalid duration unit: ${unit}`)
  }

  return new Date(now - ms)
}

/**
 * Check if duration string format
 */
function isDuration(since: string): boolean {
  return /^\d+[mhdw]$/.test(since)
}

/**
 * Check if git is available in the vault
 */
async function checkGitAvailable(vaultPath: string): Promise<boolean> {
  try {
    const proc = Bun.spawn(['git', 'rev-parse', '--git-dir'], {
      cwd: vaultPath,
      stdout: 'pipe',
      stderr: 'pipe',
    })
    await proc.exited
    return proc.exitCode === 0
  } catch {
    return false
  }
}

/**
 * Truncate content if needed
 */
function truncateContent(content: string, maxLength: number): string {
  if (content.length <= maxLength) {
    return content
  }
  return `${content.slice(0, maxLength)}\n... [truncated, ${content.length - maxLength} more chars]`
}

/**
 * Get changes using git log and diff
 */
async function getGitDiff(
  vaultPath: string,
  since: string,
  includeContent: boolean,
  excludePatterns: string[],
  maxFiles: number,
  maxContentLength: number
): Promise<Omit<VaultDiffResult, 'timestamp' | 'since'>> {
  const modified: FileChange[] = []
  const created: FileChange[] = []
  const deleted: string[] = []

  // Get list of changed files using git log
  const proc = Bun.spawn(
    ['git', 'log', `--since=${since}`, '--name-status', '--pretty=format:', '--', '*.md'],
    {
      cwd: vaultPath,
      stdout: 'pipe',
      stderr: 'pipe',
    }
  )

  const output = await new Response(proc.stdout).text()
  await proc.exited

  if (proc.exitCode !== 0) {
    throw new Error('Git command failed')
  }

  // Parse git output
  const lines = output.split('\n').filter((line) => line.trim())
  const fileChanges = new Map<string, 'A' | 'M' | 'D'>()

  for (const line of lines) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 2) continue

    const status = parts[0] as 'A' | 'M' | 'D'
    const filePath = parts[1]

    // Only include .md files
    if (!filePath.endsWith('.md')) continue

    // Apply exclude patterns
    if (shouldExclude(filePath, excludePatterns)) continue

    // Track most recent status for each file
    if (!fileChanges.has(filePath)) {
      fileChanges.set(filePath, status)
    }
  }

  // Process changes
  for (const [filePath, status] of fileChanges) {
    const fullPath = join(vaultPath, filePath)

    if (status === 'D') {
      deleted.push(filePath)
    } else {
      // Get file mtime
      let lastModified: string
      try {
        const stats = await stat(fullPath)
        lastModified = stats.mtime.toISOString()
      } catch {
        // File might not exist anymore
        continue
      }

      const change: FileChange = {
        path: filePath,
        lastModified,
      }

      if (includeContent) {
        try {
          const fullContent = await Bun.file(fullPath).text()
          change.content = truncateContent(fullContent, maxContentLength)
        } catch {
          // Ignore read errors
        }
      }

      if (status === 'A') {
        created.push(change)
      } else if (status === 'M') {
        modified.push(change)
      }
    }
  }

  // Apply limits
  const limitedModified = modified.slice(0, maxFiles)
  const limitedCreated = created.slice(0, maxFiles)
  const limitedDeleted = deleted.slice(0, maxFiles)

  return {
    method: 'git',
    changes: {
      modified: limitedModified,
      created: limitedCreated,
      deleted: limitedDeleted,
    },
    summary: {
      totalModified: modified.length,
      totalCreated: created.length,
      totalDeleted: deleted.length,
      // Add truncation info
      truncatedModified: modified.length > maxFiles,
      truncatedCreated: created.length > maxFiles,
      truncatedDeleted: deleted.length > maxFiles,
    },
  }
}

/**
 * Get changes using filesystem mtime (fallback when git not available)
 */
async function getMtimeDiff(
  vaultPath: string,
  since: string,
  includeContent: boolean,
  excludePatterns: string[],
  maxFiles: number,
  maxContentLength: number
): Promise<Omit<VaultDiffResult, 'timestamp' | 'since'>> {
  const sinceDate = new Date(since)
  const modified: FileChange[] = []
  const created: FileChange[] = []

  // Recursively scan for .md files
  const mdFiles = await findMarkdownFiles(vaultPath, vaultPath, excludePatterns)

  for (const filePath of mdFiles) {
    const fullPath = join(vaultPath, filePath)
    const stats = await stat(fullPath)

    // Check if modified since threshold
    if (stats.mtime >= sinceDate) {
      const change: FileChange = {
        path: filePath,
        lastModified: stats.mtime.toISOString(),
      }

      if (includeContent) {
        try {
          const fullContent = await Bun.file(fullPath).text()
          change.content = truncateContent(fullContent, maxContentLength)
        } catch {
          // Ignore read errors
        }
      }

      // Use birthtime to determine if created or modified
      if (stats.birthtime >= sinceDate) {
        created.push(change)
      } else {
        modified.push(change)
      }
    }
  }

  // Apply limits
  const limitedModified = modified.slice(0, maxFiles)
  const limitedCreated = created.slice(0, maxFiles)

  return {
    method: 'mtime',
    changes: {
      modified: limitedModified,
      created: limitedCreated,
      deleted: [], // Can't detect deletions with mtime
    },
    summary: {
      totalModified: modified.length,
      totalCreated: created.length,
      totalDeleted: 0,
      truncatedModified: modified.length > maxFiles,
      truncatedCreated: created.length > maxFiles,
      truncatedDeleted: false,
    },
  }
}

/**
 * Recursively find all .md files
 */
async function findMarkdownFiles(
  rootPath: string,
  currentPath: string,
  excludePatterns: string[]
): Promise<string[]> {
  const results: string[] = []

  try {
    const entries = await readdir(currentPath, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = join(currentPath, entry.name)
      const relativePath = relative(rootPath, fullPath)

      // Skip excluded patterns
      if (shouldExclude(relativePath, excludePatterns)) continue

      if (entry.isDirectory()) {
        const subFiles = await findMarkdownFiles(rootPath, fullPath, excludePatterns)
        results.push(...subFiles)
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        results.push(relativePath)
      }
    }
  } catch {
    // Ignore directories we can't read
  }

  return results
}

/**
 * Check if path should be excluded based on patterns
 */
function shouldExclude(path: string, excludePatterns: string[]): boolean {
  for (const pattern of excludePatterns) {
    if (minimatch(path, pattern)) {
      return true
    }
  }
  return false
}
