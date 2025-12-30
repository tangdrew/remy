/**
 * Obsidian Plugin
 *
 * Provides Obsidian-specific vault automation tools for task tracking,
 * change detection, backlink suggestions, and daily note management.
 *
 * Based on design: docs/obsidian-tools-spec.md
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'
import { validateConfig, validatePath } from './config'
import type { ObsidianConfig } from './types'
import { extractTasks as extractTasksImpl } from './tools/extract-tasks.js'
import { diffTasks as diffTasksImpl } from './tools/diff-tasks.js'
import { getVaultDiff as getVaultDiffImpl } from './tools/get-vault-diff'
import { getDailyNote as getDailyNoteImpl } from './tools/get-daily-note'
import { injectDigest as injectDigestImpl } from './tools/inject-digest'
import { resolve } from 'node:path'

/**
 * Tool argument interfaces
 */
interface GetVaultDiffArgs {
  since?: string
  includeContent?: boolean
  excludePatterns?: string[]
}

interface ExtractTasksArgs {
  files?: string[]
  includeCompleted?: boolean
  filter?: {
    tags?: string[]
    dueBefore?: string
    priority?: string[]
  }
}

interface DiffTasksArgs {
  baseline?: string
  createSnapshot?: boolean
  includeUnchanged?: boolean
}

interface SuggestBacklinksArgs {
  content: string
  file?: string
  maxSuggestions?: number
  minRelevance?: number
  excludeExisting?: boolean
}

interface InjectDigestArgs {
  date?: string
  section: string
  content: string
  mode?: 'replace' | 'append' | 'prepend'
  position?: 'top' | 'bottom'
  createTemplate?: string
}

interface GetDailyNoteArgs {
  date?: string
  createIfMissing?: boolean
  createTemplate?: string
  section?: string
}

/**
 * Obsidian Plugin Implementation
 *
 * Follows the ToolPlugin interface pattern from FsPlugin.
 * Each tool method throws "Not implemented" until implementation cells complete.
 */
export class ObsidianPlugin implements ToolPlugin {
  namespace = 'obsidian'
  private config: ObsidianConfig | null = null

  tools: ToolDefinition[] = [
    {
      name: 'get-vault-diff',
      description:
        'Get vault changes since last run or specified time. Returns modified, created, and deleted markdown files.',
      inputSchema: {
        type: 'object',
        properties: {
          since: {
            type: 'string',
            description:
              'ISO 8601 timestamp or duration (e.g., "2025-12-27T00:00:00Z" or "24h"). Defaults to last run timestamp.',
          },
          includeContent: {
            type: 'boolean',
            description: 'Include file content in results (default: false)',
          },
          excludePatterns: {
            type: 'array',
            items: { type: 'string' },
            description: 'Glob patterns to exclude (e.g., ["templates/**", ".obsidian/**"])',
          },
        },
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'extract-tasks',
      description:
        'Extract all task items from markdown files with Obsidian-specific parsing (checkboxes, metadata, tags).',
      inputSchema: {
        type: 'object',
        properties: {
          files: {
            type: 'array',
            items: { type: 'string' },
            description: 'File paths to parse (relative to vault). If omitted, scans entire vault.',
          },
          includeCompleted: {
            type: 'boolean',
            description: 'Include completed tasks ([x]) in results (default: false)',
          },
          filter: {
            type: 'object',
            description: 'Optional filters for tasks',
            properties: {
              tags: {
                type: 'array',
                items: { type: 'string' },
                description: 'Only tasks containing these tags (e.g., ["#work", "#urgent"])',
              },
              dueBefore: {
                type: 'string',
                description: 'Only tasks due before this date (ISO 8601 or natural language)',
              },
              priority: {
                type: 'array',
                items: {
                  type: 'string',
                  enum: ['low', 'medium', 'high', 'urgent'],
                },
                description: 'Only tasks with these priorities',
              },
            },
          },
        },
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'diff-tasks',
      description:
        'Compare current task state against last snapshot. Returns new, completed, modified, and deleted tasks.',
      inputSchema: {
        type: 'object',
        properties: {
          baseline: {
            type: 'string',
            description: 'Baseline snapshot ID to compare against (default: last snapshot)',
          },
          createSnapshot: {
            type: 'boolean',
            description: 'Save current state as new snapshot after comparison (default: true)',
          },
          includeUnchanged: {
            type: 'boolean',
            description: 'Include tasks with no changes in result (default: false)',
          },
        },
      },
      annotations: {
        readOnlyHint: false, // Creates snapshot by default
        idempotentHint: true,
      },
    },
    {
      name: 'suggest-backlinks',
      description:
        'Analyze content and suggest relevant wikilinks to add based on existing vault notes.',
      inputSchema: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description: 'Markdown content to analyze',
          },
          file: {
            type: 'string',
            description: 'Optional file path (for context and avoiding self-links)',
          },
          maxSuggestions: {
            type: 'number',
            description: 'Maximum suggestions to return (default: 10)',
          },
          minRelevance: {
            type: 'number',
            description: 'Minimum relevance score 0-1 (default: 0.3)',
          },
          excludeExisting: {
            type: 'boolean',
            description: 'Exclude notes already linked in content (default: true)',
          },
        },
        required: ['content'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'inject-digest',
      description:
        'Write digest content to daily note section. Creates file/section if missing, updates if exists.',
      inputSchema: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description:
              'Date for daily note (ISO 8601 or "today"). Defaults to today in configured timezone.',
          },
          section: {
            type: 'string',
            description: 'Section heading to write under (e.g., "Daily Digest")',
          },
          content: {
            type: 'string',
            description: 'Markdown content to inject',
          },
          mode: {
            type: 'string',
            enum: ['replace', 'append', 'prepend'],
            description: 'How to handle existing section content (default: replace)',
          },
          position: {
            type: 'string',
            enum: ['top', 'bottom'],
            description:
              'Where to place new section - top (after title) or bottom (default: bottom)',
          },
          createTemplate: {
            type: 'string',
            description: 'Template to use for new daily note (optional)',
          },
        },
        required: ['section', 'content'],
      },
      annotations: {
        destructiveHint: true,
        idempotentHint: false, // Append mode is not idempotent
      },
    },
    {
      name: 'get-daily-note',
      description:
        'Read daily note content for specified date. Creates note from template if missing.',
      inputSchema: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: 'Date for daily note (ISO 8601 or "today"). Defaults to today.',
          },
          createIfMissing: {
            type: 'boolean',
            description: 'Create note if it does not exist (default: true)',
          },
          createTemplate: {
            type: 'string',
            description: 'Template path for new note (optional)',
          },
          section: {
            type: 'string',
            description: 'Only return content from specific section (optional)',
          },
        },
      },
      annotations: {
        readOnlyHint: false, // May create file
        idempotentHint: true,
      },
    },
  ]

  /**
   * Initialize the plugin with configuration
   *
   * Validates vault path, sets up cache directory, and detects git availability.
   */
  async init(config: unknown): Promise<void> {
    // Validate and normalize config
    this.config = await validateConfig(config)

    // Verify vault path is accessible (already done in validateConfig)
    // Additional initialization will be added in implementation cells:
    // - Setup cache directory
    // - Detect git availability
    // - Initialize state tracking
  }

  /**
   * Execute a tool call
   *
   * Routes to the appropriate tool method based on toolName.
   */
  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.config) {
      throw new Error('ObsidianPlugin not initialized')
    }

    switch (toolName) {
      case 'get-vault-diff':
        return await this.getVaultDiff(args as GetVaultDiffArgs)
      case 'extract-tasks':
        return await this.extractTasks(args as ExtractTasksArgs)
      case 'diff-tasks':
        return await this.diffTasks(args as DiffTasksArgs)
      case 'suggest-backlinks':
        return await this.suggestBacklinks(args as SuggestBacklinksArgs)
      case 'inject-digest':
        return await this.injectDigest(args as InjectDigestArgs)
      case 'get-daily-note':
        return await this.getDailyNote(args as GetDailyNoteArgs)
      default:
        throw new Error(`Unknown tool: ${toolName}`)
    }
  }

  /**
   * Cleanup on shutdown
   */
  async destroy(): Promise<void> {
    this.config = null
  }

  // =========================================================================
  // Tool Implementation Methods (Placeholders)
  // =========================================================================

  private async getVaultDiff(args: GetVaultDiffArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    // Get cache directory path
    const cacheDir = resolve(this.config.vaultPath, this.config.cacheDir || '.obsidian-agent-cache')

    // Call the implementation
    return await getVaultDiffImpl({
      vaultPath: this.config.vaultPath,
      cacheDir,
      since: args.since,
      includeContent: args.includeContent,
      excludePatterns: args.excludePatterns,
    })
  }

  private async extractTasks(args: ExtractTasksArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    // Validate file paths if provided
    if (args.files) {
      for (const file of args.files) {
        validatePath(file, this.config.vaultPath)
      }
    }

    // Call the implementation
    return await extractTasksImpl({
      vaultPath: this.config.vaultPath,
      files: args.files,
      includeCompleted: args.includeCompleted,
      filter: args.filter,
    })
  }

  private async diffTasks(args: DiffTasksArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    // First extract current tasks from vault
    const extractionResult = await extractTasksImpl({
      vaultPath: this.config.vaultPath,
      includeCompleted: true, // Include all tasks for diff
    })

    // Get cache directory path
    const cacheDir = resolve(this.config.vaultPath, this.config.cacheDir)

    // Perform diff
    return await diffTasksImpl({
      currentTasks: extractionResult.tasks,
      baseline: args.baseline,
      cacheDir,
      createSnapshot: args.createSnapshot,
      includeUnchanged: args.includeUnchanged,
    })
  }

  private async suggestBacklinks(args: SuggestBacklinksArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    // Validate file path if provided
    if (args.file) {
      validatePath(args.file, this.config.vaultPath)
    }

    // Import and call the implementation
    const { suggestBacklinks: suggestBacklinksImpl } = await import('./tools/suggest-backlinks')
    return await suggestBacklinksImpl(this.config, args)
  }

  private async injectDigest(args: InjectDigestArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    return await injectDigestImpl(this.config, {
      date: args.date,
      section: args.section,
      content: args.content,
      mode: args.mode,
      position: args.position,
      createTemplate: args.createTemplate,
    })
  }

  private async getDailyNote(args: GetDailyNoteArgs): Promise<ToolResult> {
    if (!this.config) throw new Error('Not initialized')

    return await getDailyNoteImpl(this.config, {
      date: args.date,
      createIfMissing: args.createIfMissing,
      createTemplate: args.createTemplate,
      section: args.section,
    })
  }
}

/**
 * Export default instance factory
 */
export default function createObsidianPlugin(): ToolPlugin {
  return new ObsidianPlugin()
}

// Export types for use in other modules
export * from './types'
export * from './config'
export * from './parser'
