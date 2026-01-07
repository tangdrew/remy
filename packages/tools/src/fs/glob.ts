/**
 * fs:glob tool - Find files matching glob patterns
 * Uses Bun.Glob for fast pattern matching with .gitignore support
 */

import { readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { ToolDefinition, ToolResult } from '@remy/core/types'

/** Default and maximum limits for glob results */
const DEFAULT_GLOB_LIMIT = 200
const MAX_GLOB_LIMIT = 1000

interface GlobArgs {
  pattern: string
  path?: string
  limit?: number
}

interface GlobResult extends ToolResult {
  matches: string[]
  pattern: string
  basePath: string
  truncated?: boolean
  note?: string
}

/**
 * Glob tool definition following MCP spec
 */
export const globTool: ToolDefinition & {
  execute: (name: string, args: GlobArgs) => Promise<GlobResult>
} = {
  name: 'glob',
  description:
    'Find files matching glob patterns. Respects .gitignore by default. Returns results sorted by modification time (most recent first).',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: {
        type: 'string',
        description: 'Glob pattern (e.g., "**/*.ts", "src/**/*.js")',
      },
      path: {
        type: 'string',
        description: 'Directory to search in (defaults to current directory)',
      },
      limit: {
        type: 'number',
        description: `Maximum number of results to return (default: ${DEFAULT_GLOB_LIMIT}, max: ${MAX_GLOB_LIMIT})`,
      },
    },
    required: ['pattern'],
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
  },

  async execute(_name: string, args: GlobArgs): Promise<GlobResult> {
    // Validate pattern
    if (!args.pattern || args.pattern.trim() === '') {
      throw new Error('Pattern is required and cannot be empty')
    }

    // Resolve base path
    const basePath = args.path ? resolve(args.path) : process.cwd()
    const effectiveLimit = Math.min(args.limit ?? DEFAULT_GLOB_LIMIT, MAX_GLOB_LIMIT)

    // Verify directory exists
    try {
      const stats = await stat(basePath)
      if (!stats.isDirectory()) {
        throw new Error(`Path is not a directory: ${basePath}`)
      }
    } catch (error) {
      throw new Error(
        `Failed to access directory: ${basePath} - ${error instanceof Error ? error.message : String(error)}`
      )
    }

    // Load .gitignore patterns
    const ignorePatterns = await loadGitignorePatterns(basePath)

    // Use Bun.Glob for pattern matching
    const glob = new Bun.Glob(args.pattern)
    const matches: Array<{ path: string; mtime: number }> = []
    let totalFound = 0

    try {
      // Scan directory with glob pattern
      for await (const file of glob.scan({
        cwd: basePath,
        onlyFiles: true,
        followSymlinks: false,
      })) {
        // Filter out ignored paths
        if (shouldIgnore(file, ignorePatterns)) {
          continue
        }

        totalFound++

        // Only process up to a reasonable internal limit for sorting
        // (we need more than effectiveLimit to know if we should truncate)
        if (matches.length < effectiveLimit + 1) {
          // Get file stats for sorting by modification time
          try {
            const fullPath = resolve(basePath, file)
            const fileStats = await stat(fullPath)
            matches.push({
              path: file,
              mtime: fileStats.mtimeMs,
            })
          } catch {
            // Skip files we can't stat
          }
        }
      }

      // Sort by modification time (most recent first)
      matches.sort((a, b) => b.mtime - a.mtime)

      // Apply limit and detect truncation
      const truncated = matches.length > effectiveLimit
      const limitedMatches = matches.slice(0, effectiveLimit)

      // Extract just the paths as relative strings
      const sortedPaths = limitedMatches.map((m) => m.path)

      return {
        matches: sortedPaths,
        pattern: args.pattern,
        basePath,
        truncated,
        ...(truncated && {
          note: `Results truncated to ${effectiveLimit}. Use a more specific pattern or increase limit (max: ${MAX_GLOB_LIMIT}).`,
        }),
      }
    } catch (error) {
      throw new Error(
        `Glob search failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  },
}

/**
 * Load .gitignore patterns from a directory
 */
async function loadGitignorePatterns(basePath: string): Promise<string[]> {
  const gitignorePath = join(basePath, '.gitignore')
  try {
    const content = await readFile(gitignorePath, 'utf-8')
    return content
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
  } catch {
    // No .gitignore or can't read it - return empty patterns
    return []
  }
}

/**
 * Check if a path should be ignored based on .gitignore patterns
 */
function shouldIgnore(filePath: string, patterns: string[]): boolean {
  for (const pattern of patterns) {
    // Simple pattern matching - handle common cases
    if (pattern.endsWith('/')) {
      // Directory pattern - check if path starts with it
      const dirPattern = pattern.slice(0, -1)
      if (filePath.startsWith(dirPattern + '/') || filePath === dirPattern) {
        return true
      }
    } else {
      // File or simple glob pattern
      const glob = new Bun.Glob(pattern)
      if (glob.match(filePath)) {
        return true
      }
    }
  }
  return false
}

export default globTool
