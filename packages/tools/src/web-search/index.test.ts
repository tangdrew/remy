/**
 * Web Search Plugin Tests
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { WebSearchPlugin } from './index.js'

const originalFetch = globalThis.fetch

describe('WebSearchPlugin', () => {
  let plugin: WebSearchPlugin

  beforeEach(async () => {
    plugin = new WebSearchPlugin()
    await plugin.init({ apiKey: 'test-api-key' })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  describe('Plugin Metadata', () => {
    test('should have correct namespace', () => {
      expect(plugin.namespace).toBe('web-search')
    })

    test('should expose search tool', () => {
      expect(plugin.tools).toHaveLength(1)
      expect(plugin.tools[0].name).toBe('search')
    })

    test('should have correct tool schema', () => {
      const tool = plugin.tools[0]
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.inputSchema.required).toEqual(['query'])
      expect(tool.inputSchema.properties!.query).toBeDefined()
      expect(tool.inputSchema.properties!.max_results).toBeDefined()
      expect(tool.inputSchema.properties!.topic).toBeDefined()
      expect(tool.inputSchema.properties!.time_range).toBeDefined()
      expect(tool.inputSchema.properties!.include_domains).toBeDefined()
      expect(tool.inputSchema.properties!.exclude_domains).toBeDefined()
      expect(tool.inputSchema.properties!.include_answer).toBeDefined()
    })
  })

  describe('init', () => {
    test('should initialize with api key from config', async () => {
      const p = new WebSearchPlugin()
      await p.init({ apiKey: 'my-key' })
      // Should not throw when executing (key is set)
      globalThis.fetch = mock(async () =>
        new Response(JSON.stringify({ results: [], query: 'test' }), { status: 200 })
      )
      await expect(p.execute('search', { query: 'test' })).resolves.toBeDefined()
    })

    test('should initialize with empty config', async () => {
      const p = new WebSearchPlugin()
      await expect(p.init({})).resolves.toBeUndefined()
    })

    test('should fall back to TAVILY_API_KEY env var', async () => {
      const originalEnv = process.env.TAVILY_API_KEY
      process.env.TAVILY_API_KEY = 'env-key'
      try {
        const p = new WebSearchPlugin()
        await p.init({})
        globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
          const headers = init?.headers as Record<string, string>
          expect(headers.Authorization).toBe('Bearer env-key')
          return new Response(JSON.stringify({ results: [], query: 'test' }), { status: 200 })
        })
        await p.execute('search', { query: 'test' })
      } finally {
        if (originalEnv !== undefined) {
          process.env.TAVILY_API_KEY = originalEnv
        } else {
          delete process.env.TAVILY_API_KEY
        }
      }
    })
  })

  describe('execute - successful search', () => {
    test('should return search results', async () => {
      const mockResponse = {
        answer: 'Bun is a fast JavaScript runtime.',
        results: [
          {
            title: 'Bun — A fast all-in-one JavaScript runtime',
            url: 'https://bun.sh',
            content: 'Bun is a fast all-in-one JavaScript runtime.',
            score: 0.95,
          },
          {
            title: 'Bun GitHub',
            url: 'https://github.com/oven-sh/bun',
            content: 'Incredibly fast JavaScript runtime and toolkit.',
            score: 0.88,
          },
        ],
        query: 'what is bun',
      }

      globalThis.fetch = mock(async () =>
        new Response(JSON.stringify(mockResponse), { status: 200 })
      )

      const result = await plugin.execute('search', { query: 'what is bun' })

      expect(result.query).toBe('what is bun')
      expect(result.answer).toBe('Bun is a fast JavaScript runtime.')
      expect(result.results).toHaveLength(2)

      const results = result.results as Array<{ title: string; url: string; content: string; score: number }>
      expect(results[0].title).toBe('Bun — A fast all-in-one JavaScript runtime')
      expect(results[0].url).toBe('https://bun.sh')
      expect(results[0].content).toBe('Bun is a fast all-in-one JavaScript runtime.')
      expect(results[0].score).toBe(0.95)
    })

    test('should include answer when include_answer is true', async () => {
      globalThis.fetch = mock(async () =>
        new Response(
          JSON.stringify({
            answer: 'The answer is 42.',
            results: [],
            query: 'meaning of life',
          }),
          { status: 200 }
        )
      )

      const result = await plugin.execute('search', {
        query: 'meaning of life',
        include_answer: true,
      })

      expect(result.answer).toBe('The answer is 42.')
    })

    test('should omit answer when include_answer is false', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.include_answer).toBe(false)
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      const result = await plugin.execute('search', {
        query: 'test',
        include_answer: false,
      })

      expect(result.answer).toBeUndefined()
    })
  })

  describe('execute - argument validation', () => {
    test('should reject missing query', async () => {
      await expect(plugin.execute('search', {})).rejects.toThrow(/query/i)
    })

    test('should reject empty query', async () => {
      await expect(plugin.execute('search', { query: '' })).rejects.toThrow(/query/i)
    })

    test('should reject whitespace-only query', async () => {
      await expect(plugin.execute('search', { query: '   ' })).rejects.toThrow(/query/i)
    })

    test('should reject invalid arguments', async () => {
      await expect(plugin.execute('search', null)).rejects.toThrow(/invalid/i)
    })
  })

  describe('execute - missing API key', () => {
    test('should return error when no API key is configured', async () => {
      const p = new WebSearchPlugin()
      await p.init({})

      // Clear env var too
      const originalEnv = process.env.TAVILY_API_KEY
      delete process.env.TAVILY_API_KEY
      // Re-init to pick up missing env var
      const p2 = new WebSearchPlugin()
      await p2.init({})

      try {
        await expect(p2.execute('search', { query: 'test' })).rejects.toThrow(/api key/i)
      } finally {
        if (originalEnv !== undefined) {
          process.env.TAVILY_API_KEY = originalEnv
        }
      }
    })
  })

  describe('execute - HTTP errors', () => {
    test('should handle 401 unauthorized', async () => {
      globalThis.fetch = mock(async () =>
        new Response('Unauthorized', { status: 401 })
      )

      await expect(plugin.execute('search', { query: 'test' })).rejects.toThrow(/invalid.*api key/i)
    })

    test('should handle 429 rate limited', async () => {
      globalThis.fetch = mock(async () =>
        new Response('Rate Limited', { status: 429 })
      )

      await expect(plugin.execute('search', { query: 'test' })).rejects.toThrow(/rate limit/i)
    })

    test('should handle other HTTP errors', async () => {
      globalThis.fetch = mock(async () =>
        new Response('Server Error', { status: 500 })
      )

      await expect(plugin.execute('search', { query: 'test' })).rejects.toThrow(/500/i)
    })
  })

  describe('execute - timeout', () => {
    test('should handle timeout via AbortError', async () => {
      // Create plugin with very short timeout
      const p = new WebSearchPlugin({ timeout: 1, apiKey: 'test-key' })
      await p.init({})

      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        // Wait for abort signal
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted')
            err.name = 'AbortError'
            reject(err)
          })
        })
      })

      await expect(p.execute('search', { query: 'test' })).rejects.toThrow(/timeout/i)
    })
  })

  describe('execute - domain filtering', () => {
    test('should pass include_domains to API', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.include_domains).toEqual(['example.com', 'test.com'])
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', {
        query: 'test',
        include_domains: ['example.com', 'test.com'],
      })
    })

    test('should pass exclude_domains to API', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.exclude_domains).toEqual(['spam.com'])
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', {
        query: 'test',
        exclude_domains: ['spam.com'],
      })
    })
  })

  describe('execute - max_results', () => {
    test('should cap max_results at 10', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.max_results).toBe(10)
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', { query: 'test', max_results: 20 })
    })

    test('should use default max_results of 5', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.max_results).toBe(5)
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', { query: 'test' })
    })
  })

  describe('execute - topic and time_range', () => {
    test('should pass topic to API', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.topic).toBe('news')
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', { query: 'test', topic: 'news' })
    })

    test('should pass time_range to API', async () => {
      globalThis.fetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string)
        expect(body.time_range).toBe('week')
        return new Response(
          JSON.stringify({ results: [], query: 'test' }),
          { status: 200 }
        )
      })

      await plugin.execute('search', { query: 'test', time_range: 'week' })
    })
  })

  describe('execute - unknown tool', () => {
    test('should throw error for unknown tool', async () => {
      await expect(plugin.execute('unknown-tool', { query: 'test' })).rejects.toThrow(
        /unknown tool/i
      )
    })
  })

  describe('annotations', () => {
    test('should mark search as read-only', () => {
      const tool = plugin.tools[0]
      expect(tool.annotations?.readOnlyHint).toBe(true)
    })

    test('should mark search as idempotent', () => {
      const tool = plugin.tools[0]
      expect(tool.annotations?.idempotentHint).toBe(true)
    })
  })

  describe('destroy', () => {
    test('should clean up resources', async () => {
      await expect(plugin.destroy()).resolves.toBeUndefined()
    })
  })
})
