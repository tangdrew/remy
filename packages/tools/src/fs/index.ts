/**
 * Filesystem Tools Plugin
 * Provides secure filesystem operations with path validation and write controls
 */

import { readdir, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'
import { editFile } from './edit'

interface FsConfig {
  /** Root directory - all operations restricted to this path */
  rootPath: string
  /** Allow write operations (write, delete) */
  allowWrite?: boolean
}

interface ReadArgs {
  path: string
  offset?: number
  limit?: number
}

interface WriteArgs {
  path: string
  content: string
}

interface ListArgs {
  path?: string
  recursive?: boolean
  limit?: number
}

interface SearchArgs {
  path?: string
  pattern: string
  contentSearch?: boolean
  limit?: number
}

interface EditArgs {
  path: string
  oldString: string
  newString: string
  replaceAll?: boolean
}

/**
 * Validates that a path doesn't escape the root directory
 * @throws {Error} if path escapes root
 */
function validatePath(targetPath: string, rootPath: string): string {
  const resolvedRoot = resolve(rootPath)
  const resolvedTarget = resolve(rootPath, targetPath)
  const rel = relative(resolvedRoot, resolvedTarget)

  if (rel.startsWith('..') || resolve(resolvedRoot, rel) !== resolvedTarget) {
    throw new Error(`Path escape attempt: ${targetPath}`)
  }

  return resolvedTarget
}

/** Directories to skip during recursive operations */
const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '.cache',
  '__pycache__',
  'venv',
  '.venv',
])

/**
 * Recursively lists directory contents
 */
async function listRecursive(dirPath: string, limit?: number): Promise<string[]> {
  const results: string[] = []

  async function walk(dir: string): Promise<boolean> {
    const entries = await readdir(dir, { withFileTypes: true })

    for (const entry of entries) {
      // Check limit
      if (limit && results.length >= limit) {
        return false // Signal to stop
      }

      const fullPath = join(dir, entry.name)

      // Skip ignored directories
      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) {
        continue
      }

      results.push(fullPath)

      if (entry.isDirectory()) {
        const shouldContinue = await walk(fullPath)
        if (!shouldContinue) return false
      }
    }
    return true
  }

  await walk(dirPath)
  return results
}

/** Default and maximum limits for search results */
const DEFAULT_SEARCH_LIMIT = 100
const MAX_SEARCH_LIMIT = 500

/** Default and maximum limits for recursive list */
const DEFAULT_LIST_LIMIT = 500
const MAX_LIST_LIMIT = 2000

/** Default and maximum limits for file reading */
const DEFAULT_READ_LINES = 2000
const MAX_READ_LINES = 10000
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5MB

/**
 * Search for files by name pattern or content
 */
async function searchFiles(
  basePath: string,
  pattern: string,
  contentSearch: boolean,
  limit?: number
): Promise<{ results: string[]; truncated: boolean }> {
  const regex = new RegExp(pattern, 'i')
  const results: string[] = []
  const effectiveLimit = Math.min(limit ?? DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT)

  // Get paths - pass a higher limit since we filter afterward
  const allPaths = await listRecursive(basePath, contentSearch ? undefined : effectiveLimit * 10)

  for (const path of allPaths) {
    if (results.length >= effectiveLimit) {
      return { results, truncated: true }
    }

    // Name search
    if (regex.test(path)) {
      results.push(path)
      continue
    }

    // Content search (only for files)
    if (contentSearch) {
      try {
        const stats = await stat(path)
        if (stats.isFile()) {
          // Skip large files (>1MB) for content search
          if (stats.size > 1024 * 1024) continue

          const file = Bun.file(path)
          const content = await file.text()
          if (regex.test(content)) {
            results.push(path)
          }
        }
      } catch {
        // Skip files we can't read
      }
    }
  }

  return { results, truncated: false }
}

export class FsPlugin implements ToolPlugin {
  namespace = 'fs'
  private config: FsConfig | null = null

  tools: ToolDefinition[] = [
    {
      name: 'read',
      description:
        'Read file contents with optional line range. Large files are automatically truncated.',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Path to file (relative to rootPath)',
          },
          offset: {
            type: 'number',
            description: 'Line number to start reading from (0-based, default: 0)',
          },
          limit: {
            type: 'number',
            description: `Maximum number of lines to return (default: ${DEFAULT_READ_LINES}, max: ${MAX_READ_LINES})`,
          },
        },
        required: ['path'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'write',
      description: 'Write content to file',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Path to file (relative to rootPath)',
          },
          content: {
            type: 'string',
            description: 'Content to write',
          },
        },
        required: ['path', 'content'],
      },
      annotations: {
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    {
      name: 'list',
      description:
        'List directory contents. When recursive=true, results are limited to prevent context overflow.',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Directory path (relative to rootPath, defaults to root)',
          },
          recursive: {
            type: 'boolean',
            description: 'List recursively',
          },
          limit: {
            type: 'number',
            description:
              'Maximum number of entries to return when recursive (default: 500, max: 2000)',
          },
        },
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'search',
      description:
        'Search for files by name or content. Results are limited to prevent context overflow. Use the limit parameter to adjust (default: 100, max: 500).',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Search base path (relative to rootPath, defaults to root)',
          },
          pattern: {
            type: 'string',
            description: 'Regex pattern to search for',
          },
          contentSearch: {
            type: 'boolean',
            description: 'Search file contents (not just names)',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results to return (default: 100, max: 500)',
          },
        },
        required: ['pattern'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'edit',
      description: 'Performs exact string replacements in files with fuzzy matching support',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Path to file (relative to rootPath)',
          },
          oldString: {
            type: 'string',
            description: 'Text to replace',
          },
          newString: {
            type: 'string',
            description: 'Replacement text',
          },
          replaceAll: {
            type: 'boolean',
            description: 'Replace all occurrences (default: false)',
          },
        },
        required: ['path', 'oldString', 'newString'],
      },
      annotations: {
        destructiveHint: true,
        idempotentHint: false,
      },
    },
  ]

  async init(config: unknown): Promise<void> {
    // Validate config
    if (!config || typeof config !== 'object') {
      throw new Error('FsPlugin requires config object')
    }

    const cfg = config as Record<string, unknown>
    if (typeof cfg.rootPath !== 'string') {
      throw new Error('FsPlugin config.rootPath must be a string')
    }

    this.config = {
      rootPath: resolve(cfg.rootPath),
      allowWrite: cfg.allowWrite === true,
    }

    // Verify root path exists
    try {
      const stats = await stat(this.config.rootPath)
      if (!stats.isDirectory()) {
        throw new Error(`rootPath is not a directory: ${this.config.rootPath}`)
      }
    } catch (error) {
      throw new Error(
        `Failed to access rootPath: ${this.config.rootPath} - ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.config) {
      throw new Error('FsPlugin not initialized')
    }

    switch (toolName) {
      case 'read':
        return await this.read(args as ReadArgs)
      case 'write':
        return await this.write(args as WriteArgs)
      case 'list':
        return await this.list(args as ListArgs)
      case 'search':
        return await this.search(args as SearchArgs)
      case 'edit':
        return await this.edit(args as EditArgs)
      default:
        throw new Error(`Unknown tool: ${toolName}`)
    }
  }

  private async read(args: ReadArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    if (!args.path || typeof args.path !== 'string') {
      throw new Error('path is required and must be a string')
    }

    const fullPath = validatePath(args.path, this.config.rootPath)

    try {
      const file = Bun.file(fullPath)

      // Check file size first
      const size = file.size
      if (size > MAX_FILE_SIZE_BYTES) {
        throw new Error(
          `File too large: ${(size / (1024 * 1024)).toFixed(1)}MB exceeds ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB limit. Consider reading specific line ranges.`
        )
      }

      const content = await file.text()
      const lines = content.split('\n')
      const totalLines = lines.length

      // Apply offset and limit
      const offset = args.offset ?? 0
      const limit = Math.min(args.limit ?? DEFAULT_READ_LINES, MAX_READ_LINES)
      const endLine = Math.min(offset + limit, totalLines)

      const selectedLines = lines.slice(offset, endLine)
      const truncated = endLine < totalLines

      return {
        content: selectedLines.join('\n'),
        path: fullPath,
        totalLines,
        startLine: offset,
        endLine: endLine - 1,
        truncated,
        ...(truncated && {
          note: `Showing lines ${offset}-${endLine - 1} of ${totalLines}. Use offset/limit to read more.`,
        }),
      }
    } catch (error) {
      throw new Error(
        `Failed to read file: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private async write(args: WriteArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    if (!this.config.allowWrite) {
      throw new Error('Write operations disabled (allowWrite=false)')
    }

    if (!args.path || typeof args.path !== 'string') {
      throw new Error('path is required and must be a string')
    }

    if (args.content === undefined || args.content === null) {
      throw new Error('content is required')
    }

    const fullPath = validatePath(args.path, this.config.rootPath)

    try {
      await Bun.write(fullPath, args.content)
      return { success: true, path: fullPath }
    } catch (error) {
      throw new Error(
        `Failed to write file: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private async list(args: ListArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    const basePath = args.path
      ? validatePath(args.path, this.config.rootPath)
      : this.config.rootPath

    try {
      if (args.recursive) {
        const effectiveLimit = Math.min(args.limit ?? DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT)
        const paths = await listRecursive(basePath, effectiveLimit)
        const truncated = paths.length >= effectiveLimit
        return {
          paths,
          basePath,
          truncated,
          ...(truncated && {
            note: `Results truncated to ${effectiveLimit}. Use limit parameter to adjust (max: ${MAX_LIST_LIMIT}).`,
          }),
        }
      } else {
        const entries = await readdir(basePath, { withFileTypes: true })
        const paths = entries.map((e) => ({
          name: e.name,
          path: join(basePath, e.name),
          type: e.isDirectory() ? 'directory' : e.isFile() ? 'file' : 'other',
        }))
        return { entries: paths, basePath }
      }
    } catch (error) {
      throw new Error(
        `Failed to list directory: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  private async search(args: SearchArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    const basePath = args.path
      ? validatePath(args.path, this.config.rootPath)
      : this.config.rootPath

    try {
      const { results: matches, truncated } = await searchFiles(
        basePath,
        args.pattern,
        args.contentSearch ?? false,
        args.limit
      )
      return {
        matches,
        basePath,
        pattern: args.pattern,
        truncated,
        ...(truncated && {
          note: `Results truncated. Use a more specific pattern or increase limit (max: ${MAX_SEARCH_LIMIT}).`,
        }),
      }
    } catch (error) {
      throw new Error(`Search failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private async edit(args: EditArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    if (!this.config.allowWrite) {
      throw new Error('Write operations disabled (allowWrite=false)')
    }

    if (!args.path || typeof args.path !== 'string') {
      throw new Error('path is required and must be a string')
    }

    const fullPath = validatePath(args.path, this.config.rootPath)

    try {
      const result = await editFile({
        filePath: fullPath,
        oldString: args.oldString,
        newString: args.newString,
        replaceAll: args.replaceAll,
      })

      if (!result.success) {
        throw new Error(result.error || 'Edit failed')
      }

      return {
        success: true,
        path: fullPath,
        replacements: result.replacements,
        strategy: result.strategy,
      }
    } catch (error) {
      throw new Error(`Edit failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async destroy(): Promise<void> {
    this.config = null
  }
}

// Export individual tool definitions
export { globTool } from './glob.js'
export { grepTool } from './grep.js'

// Export default instance factory
export default function createFsPlugin(): ToolPlugin {
  return new FsPlugin()
}
