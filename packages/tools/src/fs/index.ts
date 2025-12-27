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
}

interface WriteArgs {
  path: string
  content: string
}

interface ListArgs {
  path?: string
  recursive?: boolean
}

interface SearchArgs {
  path?: string
  pattern: string
  contentSearch?: boolean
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

/**
 * Recursively lists directory contents
 */
async function listRecursive(dirPath: string): Promise<string[]> {
  const results: string[] = []
  const entries = await readdir(dirPath, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name)
    results.push(fullPath)

    if (entry.isDirectory()) {
      const nested = await listRecursive(fullPath)
      results.push(...nested)
    }
  }

  return results
}

/**
 * Search for files by name pattern or content
 */
async function searchFiles(
  basePath: string,
  pattern: string,
  contentSearch: boolean
): Promise<string[]> {
  const regex = new RegExp(pattern, 'i')
  const results: string[] = []
  const allPaths = await listRecursive(basePath)

  for (const path of allPaths) {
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

  return results
}

export class FsPlugin implements ToolPlugin {
  namespace = 'fs'
  private config: FsConfig | null = null

  tools: ToolDefinition[] = [
    {
      name: 'read',
      description: 'Read file contents',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Path to file (relative to rootPath)',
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
      description: 'List directory contents',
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
        },
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'search',
      description: 'Search for files by name or content',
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

    const fullPath = validatePath(args.path, this.config.rootPath)

    try {
      const file = Bun.file(fullPath)
      const content = await file.text()
      return { content, path: fullPath }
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
        const paths = await listRecursive(basePath)
        return { paths, basePath }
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
      const matches = await searchFiles(basePath, args.pattern, args.contentSearch ?? false)
      return { matches, basePath, pattern: args.pattern }
    } catch (error) {
      throw new Error(`Search failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private async edit(args: EditArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    if (!this.config.allowWrite) {
      throw new Error('Write operations disabled (allowWrite=false)')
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
