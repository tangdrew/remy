/**
 * fs:grep tool - Search file contents using regex
 * Uses ripgrep (rg) if available, falls back to manual search
 */

import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import type { ToolDefinition, ToolResult } from '@remy/core/types'

interface GrepArgs {
  pattern: string
  path?: string
  include?: string
  limit?: number
}

interface GrepMatch {
  file: string
  line: string
  lineNumber: number
}

/** Default and maximum limits for grep results */
const DEFAULT_GREP_LIMIT = 200
const MAX_GREP_LIMIT = 1000

interface GrepResult extends ToolResult {
  matches: GrepMatch[]
  pattern: string
  basePath: string
  truncated?: boolean
  note?: string
}

/**
 * Grep tool definition following MCP spec
 */
export const grepTool: ToolDefinition & {
  execute: (name: string, args: GrepArgs) => Promise<GrepResult>
} = {
  name: 'grep',
  description:
    'Search file contents using regex patterns. Uses ripgrep (rg) if available for fast search. Returns file paths with line numbers and matched content.',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: {
        type: 'string',
        description: 'Regex pattern to search for',
      },
      path: {
        type: 'string',
        description: 'Directory to search in (defaults to current directory)',
      },
      include: {
        type: 'string',
        description: 'File pattern filter (e.g., "*.ts", "*.{js,jsx}")',
      },
      limit: {
        type: 'number',
        description: `Maximum number of matches to return (default: ${DEFAULT_GREP_LIMIT}, max: ${MAX_GREP_LIMIT})`,
      },
    },
    required: ['pattern'],
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
  },

  async execute(_name: string, args: GrepArgs): Promise<GrepResult> {
    // Validate pattern
    if (!args.pattern || args.pattern.trim() === '') {
      throw new Error('Pattern is required and cannot be empty')
    }

    // Validate regex pattern
    try {
      new RegExp(args.pattern)
    } catch (error) {
      throw new Error(
        `Invalid regex pattern: ${error instanceof Error ? error.message : String(error)}`
      )
    }

    // Resolve base path
    const basePath = args.path ? resolve(args.path) : process.cwd()
    const effectiveLimit = Math.min(args.limit ?? DEFAULT_GREP_LIMIT, MAX_GREP_LIMIT)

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

    // Try ripgrep first, fallback to manual search
    const useRipgrep = await checkRipgrepAvailable()
    const allMatches = useRipgrep
      ? await searchWithRipgrep(basePath, args.pattern, args.include)
      : await searchManually(basePath, args.pattern, args.include)

    // Apply limit
    const truncated = allMatches.length > effectiveLimit
    const matches = allMatches.slice(0, effectiveLimit)

    return {
      matches,
      pattern: args.pattern,
      basePath,
      truncated,
      ...(truncated && {
        note: `Results truncated from ${allMatches.length} to ${effectiveLimit}. Use a more specific pattern or increase limit (max: ${MAX_GREP_LIMIT}).`,
      }),
    }
  },
}

/**
 * Check if ripgrep (rg) is available
 */
async function checkRipgrepAvailable(): Promise<boolean> {
  try {
    const proc = Bun.spawn(['which', 'rg'], {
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
 * Search using ripgrep (fast)
 */
async function searchWithRipgrep(
  basePath: string,
  pattern: string,
  include?: string
): Promise<GrepMatch[]> {
  const args = [
    'rg',
    '--line-number',
    '--no-heading',
    '--with-filename',
    '--color=never',
    pattern,
    basePath,
  ]

  if (include) {
    args.splice(5, 0, '--glob', include)
  }

  try {
    const proc = Bun.spawn(args, {
      stdout: 'pipe',
      stderr: 'pipe',
    })

    const output = await new Response(proc.stdout).text()
    await proc.exited

    if (proc.exitCode !== 0 && proc.exitCode !== 1) {
      // Exit code 1 means no matches (which is fine)
      // Other non-zero codes indicate errors
      const errorOutput = await new Response(proc.stderr).text()
      throw new Error(`Ripgrep failed: ${errorOutput}`)
    }

    return parseRipgrepOutput(output, basePath)
  } catch (error) {
    throw new Error(
      `Ripgrep search failed: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * Parse ripgrep output format: filename:lineNumber:line
 */
function parseRipgrepOutput(output: string, basePath: string): GrepMatch[] {
  if (!output.trim()) {
    return []
  }

  const matches: GrepMatch[] = []
  const lines = output.trim().split('\n')

  for (const line of lines) {
    // Format: /path/to/file:123:content of line
    const match = line.match(/^([^:]+):(\d+):(.*)$/)
    if (match) {
      const [, filePath, lineNum, content] = match
      matches.push({
        file: relative(basePath, filePath),
        lineNumber: Number.parseInt(lineNum, 10),
        line: content,
      })
    }
  }

  return matches
}

/**
 * Manual search fallback (slower)
 */
async function searchManually(
  basePath: string,
  pattern: string,
  include?: string
): Promise<GrepMatch[]> {
  const regex = new RegExp(pattern)
  const includeGlob = include ? new Bun.Glob(include) : null
  const matches: GrepMatch[] = []

  // Recursively search files
  async function searchDir(dirPath: string): Promise<void> {
    const entries = await readdir(dirPath, { withFileTypes: true })

    for (const entry of entries) {
      const fullPath = join(dirPath, entry.name)

      if (entry.isDirectory()) {
        // Skip common ignore directories
        if (['node_modules', '.git', 'dist', 'build'].includes(entry.name)) {
          continue
        }
        await searchDir(fullPath)
      } else if (entry.isFile()) {
        const relativePath = relative(basePath, fullPath)

        // Apply file filter if specified
        if (includeGlob && !includeGlob.match(relativePath)) {
          continue
        }

        // Search file content
        try {
          const content = await readFile(fullPath, 'utf-8')
          const lines = content.split('\n')

          for (let i = 0; i < lines.length; i++) {
            if (regex.test(lines[i])) {
              matches.push({
                file: relativePath,
                lineNumber: i + 1,
                line: lines[i],
              })
            }
          }
        } catch {
          // Skip files we can't read (binary, permissions, etc.)
        }
      }
    }
  }

  await searchDir(basePath)
  return matches
}

export default grepTool
