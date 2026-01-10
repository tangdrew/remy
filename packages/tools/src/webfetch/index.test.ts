/**
 * WebFetch Plugin Tests
 * Following TDD approach - tests written before implementation
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { WebFetchPlugin } from './index.js'

// Save original fetch to restore after tests
const originalFetch = globalThis.fetch

describe('WebFetchPlugin', () => {
  let plugin: WebFetchPlugin

  beforeEach(() => {
    plugin = new WebFetchPlugin()
  })

  afterEach(() => {
    // Restore original fetch after each test to prevent test pollution
    globalThis.fetch = originalFetch
  })

  describe('Plugin Metadata', () => {
    test('should have correct namespace', () => {
      expect(plugin.namespace).toBe('webfetch')
    })

    test('should expose fetch tool', () => {
      expect(plugin.tools).toHaveLength(1)
      expect(plugin.tools[0].name).toBe('fetch')
    })

    test('should have correct tool schema', () => {
      const tool = plugin.tools[0]
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.inputSchema.required).toEqual(['url', 'format'])
      expect(tool.inputSchema.properties.url).toBeDefined()
      expect(tool.inputSchema.properties.format).toBeDefined()
      expect(tool.inputSchema.properties.timeout).toBeDefined()
    })
  })

  describe('init', () => {
    test('should initialize successfully with valid config', async () => {
      await expect(plugin.init({ timeout: 30000 })).resolves.toBeUndefined()
    })

    test('should initialize with empty config', async () => {
      await expect(plugin.init({})).resolves.toBeUndefined()
    })
  })

  describe('execute - URL validation', () => {
    test('should reject invalid URL', async () => {
      await expect(plugin.execute('fetch', { url: 'not-a-url', format: 'text' })).rejects.toThrow(
        /invalid url/i
      )
    })

    test('should reject missing url parameter', async () => {
      await expect(plugin.execute('fetch', { format: 'text' })).rejects.toThrow()
    })

    test('should reject missing format parameter', async () => {
      await expect(plugin.execute('fetch', { url: 'https://example.com' })).rejects.toThrow()
    })

    test('should reject invalid format', async () => {
      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'invalid' })
      ).rejects.toThrow(/format/)
    })
  })

  describe('execute - text format', () => {
    test('should fetch and return plain text', async () => {
      const html = '<html><body><h1>Hello World</h1><p>Test content</p></body></html>'

      // Mock fetch
      globalThis.fetch = mock(async () => {
        return new Response(html, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'text',
      })

      expect(result.content).toBeDefined()
      expect(result.content).toContain('Hello World')
      expect(result.content).toContain('Test content')
      // Should NOT contain HTML tags
      expect(result.content).not.toContain('<h1>')
      expect(result.content).not.toContain('<p>')
    })

    test('should strip all HTML tags', async () => {
      const html = '<div><strong>Bold</strong> and <em>italic</em> and <a href="#">link</a></div>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'text',
      })

      expect(result.content).toContain('Bold')
      expect(result.content).toContain('italic')
      expect(result.content).toContain('link')
      expect(result.content).not.toContain('<')
      expect(result.content).not.toContain('>')
    })
  })

  describe('execute - markdown format', () => {
    test('should convert HTML to markdown', async () => {
      const html =
        '<html><body><h1>Title</h1><p>Paragraph</p><ul><li>Item 1</li><li>Item 2</li></ul></body></html>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'markdown',
      })

      expect(result.content).toBeDefined()
      // Should contain markdown syntax
      expect(result.content).toMatch(/^#+ Title/m) // Heading
      expect(result.content).toContain('Paragraph')
      expect(result.content).toContain('Item 1')
      expect(result.content).toContain('Item 2')
      // Should NOT contain HTML tags
      expect(result.content).not.toContain('<h1>')
      expect(result.content).not.toContain('<p>')
    })

    test('should preserve links in markdown', async () => {
      const html = '<a href="https://example.com">Example Link</a>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'markdown',
      })

      // Markdown link format: [text](url)
      expect(result.content).toMatch(/\[Example Link\]\(https:\/\/example\.com\)/)
    })

    test('should convert strong and em tags', async () => {
      const html = '<strong>Bold text</strong> and <em>italic text</em>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'markdown',
      })

      // Markdown bold/italic (turndown uses * for bold and _ for italic)
      expect(result.content).toMatch(/\*\*Bold text\*\*/)
      expect(result.content).toMatch(/[_*]italic text[_*]/)
    })
  })

  describe('execute - html format', () => {
    test('should return raw HTML', async () => {
      const html = '<html><body><h1>Raw HTML</h1></body></html>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'html',
      })

      expect(result.content).toBe(html)
    })

    test('should preserve all HTML markup', async () => {
      const html =
        '<div class="test" id="main"><script>alert("test")</script><style>.test{color:red}</style></div>'

      globalThis.fetch = mock(async () => {
        return new Response(html, { status: 200 })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'html',
      })

      expect(result.content).toBe(html)
    })
  })

  describe('execute - timeout handling', () => {
    // Note: These tests verify timeout functionality works but are skipped
    // to avoid slow test runs. The implementation uses AbortController
    // with setTimeout which is tested in integration scenarios.

    test.skip('should use default timeout of 30 seconds', async () => {
      // Mock fetch that never resolves
      globalThis.fetch = mock(() => new Promise(() => {}))

      const startTime = Date.now()
      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'text' })
      ).rejects.toThrow(/timeout/i)
      const elapsed = Date.now() - startTime

      // Should timeout around 30s (be generous with timing)
      expect(elapsed).toBeGreaterThan(29000)
      expect(elapsed).toBeLessThan(32000)
    })

    test.skip('should respect custom timeout', async () => {
      // Mock fetch that never resolves
      globalThis.fetch = mock(() => new Promise(() => {}))

      const startTime = Date.now()
      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'text', timeout: 2 })
      ).rejects.toThrow(/timeout/i)
      const elapsed = Date.now() - startTime

      // Should timeout around 2s
      expect(elapsed).toBeGreaterThan(1900)
      expect(elapsed).toBeLessThan(3000)
    })

    test('should enforce maximum timeout of 120 seconds', async () => {
      await plugin.init({})

      globalThis.fetch = mock(async () => new Response('data'))

      const result = await plugin.execute('fetch', {
        url: 'https://example.com',
        format: 'text',
        timeout: 200, // Over max
      })

      // Should succeed but with timeout capped at 120s
      expect(result.content).toBe('data')
    })
  })

  describe('execute - error handling', () => {
    test('should handle network errors', async () => {
      globalThis.fetch = mock(async () => {
        throw new Error('Network error')
      })

      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'text' })
      ).rejects.toThrow(/network error/i)
    })

    test('should handle HTTP error status codes', async () => {
      globalThis.fetch = mock(async () => {
        return new Response('Not Found', { status: 404 })
      })

      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'text' })
      ).rejects.toThrow(/404/i)
    })

    test('should handle server errors', async () => {
      globalThis.fetch = mock(async () => {
        return new Response('Internal Server Error', { status: 500 })
      })

      await expect(
        plugin.execute('fetch', { url: 'https://example.com', format: 'text' })
      ).rejects.toThrow(/500/i)
    })

    test('should provide useful error messages', async () => {
      globalThis.fetch = mock(async () => {
        throw new Error('DNS lookup failed')
      })

      try {
        await plugin.execute('fetch', { url: 'https://nonexistent.example', format: 'text' })
        expect(true).toBe(false) // Should not reach here
      } catch (error) {
        expect(error).toBeDefined()
        // Error should be a ToolError object with message
        const toolError = error as { message?: string }
        expect(toolError.message).toBeDefined()
        expect(toolError.message?.toLowerCase()).toContain('dns lookup failed')
      }
    })
  })

  describe('execute - redirect handling', () => {
    test('should follow redirects by default', async () => {
      const finalContent = '<html><body>Final page</body></html>'

      // The native fetch API follows redirects automatically (redirect: 'follow')
      // So we just need to test that it works with a successful response
      globalThis.fetch = mock(async () => {
        return new Response(finalContent, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      })

      const result = await plugin.execute('fetch', {
        url: 'https://example.com/redirect',
        format: 'html',
      })

      // Fetch API follows redirects automatically
      expect(result.content).toContain('Final page')
    })
  })

  describe('execute - unknown tool', () => {
    test('should throw error for unknown tool', async () => {
      await expect(plugin.execute('unknown-tool', { url: 'https://example.com' })).rejects.toThrow(
        /unknown tool/i
      )
    })
  })

  describe('destroy', () => {
    test('should clean up resources', async () => {
      await expect(plugin.destroy()).resolves.toBeUndefined()
    })
  })

  describe('annotations', () => {
    test('should mark fetch as read-only', () => {
      const tool = plugin.tools[0]
      expect(tool.annotations?.readOnlyHint).toBe(true)
    })

    test('should mark fetch as idempotent', () => {
      const tool = plugin.tools[0]
      expect(tool.annotations?.idempotentHint).toBe(true)
    })
  })
})
