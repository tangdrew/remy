/**
 * Web Search Plugin
 *
 * Provides web search via Tavily Search API.
 */

import type { ToolDefinition, ToolError, ToolPlugin, ToolResult } from '@remy/core'

export interface WebSearchConfig {
  /** Tavily API key */
  apiKey?: string
  /** Default max results (default: 5) */
  maxResults?: number
  /** Request timeout in ms (default: 30000) */
  timeout?: number
}

interface SearchArgs {
  query: string
  max_results?: number
  topic?: 'general' | 'news' | 'finance'
  time_range?: 'day' | 'week' | 'month' | 'year'
  include_domains?: string[]
  exclude_domains?: string[]
  include_answer?: boolean
}

const DEFAULT_TIMEOUT_MS = 30000
const DEFAULT_MAX_RESULTS = 5
const MAX_RESULTS_LIMIT = 10
const MAX_RESPONSE_CHARS = 30000
const TAVILY_API_URL = 'https://api.tavily.com/search'

export class WebSearchPlugin implements ToolPlugin {
  namespace = 'web-search'

  private apiKey: string | undefined
  private defaultMaxResults = DEFAULT_MAX_RESULTS
  private timeout = DEFAULT_TIMEOUT_MS

  tools: ToolDefinition[] = [
    {
      name: 'search',
      description:
        'Search the web and return relevant results with snippets. Use this to find current information, recent events, documentation, or any web content.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query',
          },
          max_results: {
            type: 'number',
            description: 'Number of results to return (default 5, max 10)',
          },
          topic: {
            type: 'string',
            enum: ['general', 'news', 'finance'],
            description: 'Search category',
          },
          time_range: {
            type: 'string',
            enum: ['day', 'week', 'month', 'year'],
            description: 'Recency filter',
          },
          include_domains: {
            type: 'array',
            items: { type: 'string' },
            description: 'Restrict results to these domains',
          },
          exclude_domains: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exclude results from these domains',
          },
          include_answer: {
            type: 'boolean',
            description: 'Include AI-generated answer summary (default true)',
          },
        },
        required: ['query'],
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
  ]

  constructor(config?: WebSearchConfig) {
    if (config?.apiKey) {
      this.apiKey = config.apiKey
    }
    if (config?.maxResults) {
      this.defaultMaxResults = Math.min(config.maxResults, MAX_RESULTS_LIMIT)
    }
    if (config?.timeout) {
      this.timeout = config.timeout
    }
  }

  async init(config: unknown): Promise<void> {
    if (config && typeof config === 'object') {
      const c = config as Partial<WebSearchConfig>
      if (c.apiKey) this.apiKey = c.apiKey
      if (c.maxResults) this.defaultMaxResults = Math.min(c.maxResults, MAX_RESULTS_LIMIT)
      if (c.timeout) this.timeout = c.timeout
    }

    // Fall back to environment variable
    if (!this.apiKey) {
      this.apiKey = process.env.TAVILY_API_KEY
    }
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (toolName !== 'search') {
      throw this.createError(`Unknown tool: ${toolName}`, 'UNKNOWN_TOOL')
    }

    return this.search(args)
  }

  async destroy(): Promise<void> {
    // No resources to clean up
  }

  private async search(args: unknown): Promise<ToolResult> {
    const parsed = this.parseSearchArgs(args)

    if (!this.apiKey) {
      throw this.createError(
        'Tavily API key not configured. Set TAVILY_API_KEY environment variable or configure apiKey in plugin config.',
        'MISSING_API_KEY'
      )
    }

    const maxResults = Math.min(parsed.max_results ?? this.defaultMaxResults, MAX_RESULTS_LIMIT)
    const includeAnswer = parsed.include_answer ?? true

    const body: Record<string, unknown> = {
      query: parsed.query,
      max_results: maxResults,
      search_depth: 'basic',
      include_answer: includeAnswer,
    }

    if (parsed.topic) body.topic = parsed.topic
    if (parsed.time_range) body.time_range = parsed.time_range
    if (parsed.include_domains?.length) body.include_domains = parsed.include_domains
    if (parsed.exclude_domains?.length) body.exclude_domains = parsed.exclude_domains

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), this.timeout)

    try {
      const response = await fetch(TAVILY_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        if (response.status === 401) {
          throw this.createError('Invalid Tavily API key', 'HTTP_401')
        }
        if (response.status === 429) {
          throw this.createError('Tavily rate limit exceeded', 'RATE_LIMITED')
        }
        throw this.createError(
          `HTTP ${response.status}: ${response.statusText}`,
          `HTTP_${response.status}`
        )
      }

      const data = (await response.json()) as {
        answer?: string
        results?: Array<{
          title: string
          url: string
          content: string
          score: number
        }>
        query?: string
      }

      const result: ToolResult = {
        query: parsed.query,
        results:
          data.results?.map((r) => ({
            title: r.title,
            url: r.url,
            content: r.content,
            score: r.score,
          })) ?? [],
      }

      if (includeAnswer && data.answer) {
        result.answer = data.answer
      }

      // Truncate total response to avoid exceeding limits
      const serialized = JSON.stringify(result)
      if (serialized.length > MAX_RESPONSE_CHARS) {
        const truncatedResults = []
        let currentLength = JSON.stringify({ query: result.query, answer: result.answer }).length

        for (const r of (result.results as Array<Record<string, unknown>>) ?? []) {
          const entryLength = JSON.stringify(r).length
          if (currentLength + entryLength > MAX_RESPONSE_CHARS - 100) break
          truncatedResults.push(r)
          currentLength += entryLength
        }

        result.results = truncatedResults
        result.truncated = true
      }

      return result
    } catch (error) {
      clearTimeout(timeoutId)

      if (error instanceof Error && error.name === 'AbortError') {
        throw this.createError(
          `Request timeout after ${this.timeout / 1000} seconds`,
          'TIMEOUT'
        )
      }

      if (error && typeof error === 'object' && 'code' in error) {
        throw error
      }

      const message = error instanceof Error ? error.message : String(error)
      throw this.createError(`Search failed: ${message}`, 'SEARCH_FAILED')
    }
  }

  private parseSearchArgs(args: unknown): SearchArgs {
    if (!args || typeof args !== 'object') {
      throw this.createError('Invalid arguments', 'INVALID_ARGS')
    }

    const obj = args as Record<string, unknown>

    if (typeof obj.query !== 'string' || !obj.query.trim()) {
      throw this.createError('query must be a non-empty string', 'INVALID_QUERY')
    }

    const validTopics = ['general', 'news', 'finance']
    if (obj.topic !== undefined && (typeof obj.topic !== 'string' || !validTopics.includes(obj.topic))) {
      throw this.createError(`topic must be one of: ${validTopics.join(', ')}`, 'INVALID_ARGS')
    }

    const validTimeRanges = ['day', 'week', 'month', 'year']
    if (
      obj.time_range !== undefined &&
      (typeof obj.time_range !== 'string' || !validTimeRanges.includes(obj.time_range))
    ) {
      throw this.createError(`time_range must be one of: ${validTimeRanges.join(', ')}`, 'INVALID_ARGS')
    }

    return {
      query: obj.query.trim(),
      max_results: typeof obj.max_results === 'number' ? obj.max_results : undefined,
      topic: obj.topic as SearchArgs['topic'],
      time_range: obj.time_range as SearchArgs['time_range'],
      include_domains: Array.isArray(obj.include_domains) ? obj.include_domains : undefined,
      exclude_domains: Array.isArray(obj.exclude_domains) ? obj.exclude_domains : undefined,
      include_answer: typeof obj.include_answer === 'boolean' ? obj.include_answer : undefined,
    }
  }

  private createError(message: string, code: string): ToolError {
    return {
      message,
      code,
    }
  }
}

export function createWebSearchPlugin(config?: WebSearchConfig): ToolPlugin {
  return new WebSearchPlugin(config)
}

export default createWebSearchPlugin
