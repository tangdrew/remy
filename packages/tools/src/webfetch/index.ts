/**
 * WebFetch Plugin
 *
 * Provides URL fetching with HTML to markdown conversion.
 */

import type { ToolDefinition, ToolError, ToolPlugin, ToolResult } from '@remy/core'
import TurndownService from 'turndown'

export interface WebFetchConfig {
  /** Default timeout in milliseconds */
  timeout?: number
}

interface FetchArgs {
  url: string
  format: 'text' | 'markdown' | 'html'
  timeout?: number
}

/**
 * Default timeout in seconds
 */
const DEFAULT_TIMEOUT_SECONDS = 30

/**
 * Maximum allowed timeout in seconds
 */
const MAX_TIMEOUT_SECONDS = 120

/**
 * Validate URL format
 */
function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Strip HTML tags and return plain text
 */
function htmlToText(html: string): string {
  // Remove script and style tags and their content
  let text = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
  text = text.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')

  // Remove all other HTML tags
  text = text.replace(/<[^>]+>/g, '')

  // Decode HTML entities
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")

  // Clean up whitespace
  text = text.replace(/\n\s*\n/g, '\n\n') // Multiple newlines to double
  text = text.trim()

  return text
}

export class WebFetchPlugin implements ToolPlugin {
  namespace = 'webfetch'

  private config: WebFetchConfig = {
    timeout: DEFAULT_TIMEOUT_SECONDS * 1000,
  }

  private turndown: TurndownService

  tools: ToolDefinition[] = [
    {
      name: 'fetch',
      description: 'Fetch URL content and convert to markdown',
      inputSchema: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'URL to fetch',
          },
          format: {
            type: 'string',
            enum: ['text', 'markdown', 'html'],
            description: 'Output format',
          },
          timeout: {
            type: 'number',
            description: 'Timeout in seconds (max 120)',
          },
        },
        required: ['url', 'format'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
  ]

  constructor(config?: WebFetchConfig) {
    if (config?.timeout) {
      this.config.timeout = config.timeout
    }

    // Initialize Turndown for markdown conversion
    this.turndown = new TurndownService({
      headingStyle: 'atx', // Use # for headings
      codeBlockStyle: 'fenced',
    })
  }

  async init(config: unknown): Promise<void> {
    // Merge runtime config if provided
    if (config && typeof config === 'object') {
      const webFetchConfig = config as Partial<WebFetchConfig>
      if (webFetchConfig.timeout) {
        this.config.timeout = webFetchConfig.timeout
      }
    }
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (toolName !== 'fetch') {
      throw this.createError(`Unknown tool: ${toolName}`, 'UNKNOWN_TOOL')
    }

    return this.fetchUrl(args)
  }

  async destroy(): Promise<void> {
    // No resources to clean up
  }

  private async fetchUrl(args: unknown): Promise<ToolResult> {
    const { url, format, timeout } = this.parseFetchArgs(args)

    // Validate URL
    if (!isValidUrl(url)) {
      throw this.createError(`Invalid URL: ${url}`, 'INVALID_URL')
    }

    // Calculate timeout in milliseconds
    const timeoutMs = timeout
      ? Math.min(timeout * 1000, MAX_TIMEOUT_SECONDS * 1000)
      : this.config.timeout || DEFAULT_TIMEOUT_SECONDS * 1000

    // Create AbortController for timeout
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

    try {
      // Fetch URL with timeout
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow', // Follow redirects
      })

      clearTimeout(timeoutId)

      // Check HTTP status
      if (!response.ok) {
        throw this.createError(
          `HTTP ${response.status}: ${response.statusText}`,
          `HTTP_${response.status}`
        )
      }

      // Get content
      const html = await response.text()

      // Format content based on requested format
      let content: string
      switch (format) {
        case 'html':
          content = html
          break
        case 'markdown':
          content = this.turndown.turndown(html)
          break
        case 'text':
          content = htmlToText(html)
          break
        default:
          throw this.createError(`Invalid format: ${format}`, 'INVALID_FORMAT')
      }

      return {
        content,
        url,
        format,
      }
    } catch (error) {
      clearTimeout(timeoutId)

      // Handle abort (timeout)
      if (error instanceof Error && error.name === 'AbortError') {
        throw this.createError(`Request timeout after ${timeoutMs / 1000} seconds`, 'TIMEOUT')
      }

      // Handle other errors
      if (error && typeof error === 'object' && 'code' in error) {
        // Already a ToolError
        throw error
      }

      // Wrap other errors
      const message = error instanceof Error ? error.message : String(error)
      throw this.createError(`Failed to fetch URL: ${message}`, 'FETCH_FAILED')
    }
  }

  private parseFetchArgs(args: unknown): FetchArgs {
    if (!args || typeof args !== 'object') {
      throw this.createError('Invalid arguments', 'INVALID_ARGS')
    }

    const obj = args as Record<string, unknown>

    if (typeof obj.url !== 'string') {
      throw this.createError('url must be a string', 'INVALID_ARGS')
    }

    if (typeof obj.format !== 'string') {
      throw this.createError('format must be a string', 'INVALID_ARGS')
    }

    const validFormats = ['text', 'markdown', 'html']
    if (!validFormats.includes(obj.format)) {
      throw this.createError(`format must be one of: ${validFormats.join(', ')}`, 'INVALID_ARGS')
    }

    return {
      url: obj.url,
      format: obj.format as 'text' | 'markdown' | 'html',
      timeout: typeof obj.timeout === 'number' ? obj.timeout : undefined,
    }
  }

  private createError(message: string, code: string): ToolError {
    return {
      message,
      code,
    }
  }
}

/**
 * Factory function for creating plugin instance
 */
export function createWebFetchPlugin(config?: WebFetchConfig): ToolPlugin {
  return new WebFetchPlugin(config)
}

export default createWebFetchPlugin
