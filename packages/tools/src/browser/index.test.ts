import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

// Mock node:child_process to avoid actually spawning Node
const mockStdinWrite = mock((data: string) => {})
let lineHandler: ((line: string) => void) | null = null
let exitHandler: (() => void) | null = null

const mockChild = {
  stdout: { on: () => {} },
  stdin: { write: mockStdinWrite },
  stderr: {},
  killed: false,
  kill: mock(() => {
    mockChild.killed = true
  }),
  on: mock((event: string, handler: Function) => {
    if (event === 'exit') exitHandler = handler as () => void
  }),
}

mock.module('node:child_process', () => ({
  spawn: mock(() => {
    mockChild.killed = false
    return mockChild
  }),
}))

// Mock readline to capture the line handler
mock.module('node:readline', () => ({
  createInterface: mock(({ input }: any) => {
    return {
      on: mock((event: string, handler: Function) => {
        if (event === 'line') lineHandler = handler as (line: string) => void
      }),
    }
  }),
}))

const { BrowserPlugin } = await import('./index.js')

// Helper: simulate bridge sending a response
function bridgeRespond(msg: Record<string, unknown>) {
  lineHandler?.(JSON.stringify(msg))
}

// Helper: intercept an RPC call and respond
function interceptRpc(respond: (msg: { id: number; method: string; params: unknown }) => Record<string, unknown>) {
  mockStdinWrite.mockImplementation((data: string) => {
    const msg = JSON.parse(data.trim())
    const result = respond(msg)
    setTimeout(() => bridgeRespond({ id: msg.id, ...result }), 0)
  })
}

describe('BrowserPlugin', () => {
  let plugin: InstanceType<typeof BrowserPlugin>

  beforeEach(() => {
    plugin = new BrowserPlugin({ host: 'localhost', port: 19988 })
    mockStdinWrite.mockClear()
    mockChild.kill.mockClear()
    mockChild.killed = false

    // Emit ready on next tick after spawn
    setTimeout(() => bridgeRespond({ ready: true }), 0)
  })

  afterEach(async () => {
    // Intercept the close RPC during destroy
    interceptRpc(() => ({ result: {} }))
    await plugin.destroy()
  })

  test('has correct namespace and tools', () => {
    expect(plugin.namespace).toBe('browser')
    expect(plugin.tools).toHaveLength(4)
    expect(plugin.tools.map((t) => t.name)).toEqual(['navigate', 'screenshot', 'extract', 'execute'])
  })

  describe('navigate', () => {
    test('navigates to URL and returns page info', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: 'about:blank', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'navigate')
          return {
            result: { url: 'https://example.com/page', title: 'Example Page', status: 200 },
          }
        return { result: {} }
      })

      const result = await plugin.execute('navigate', { url: 'https://example.com' })
      expect(result).toEqual({
        url: 'https://example.com/page',
        title: 'Example Page',
        status: 200,
      })
    })
  })

  describe('screenshot', () => {
    test('takes screenshot with accessibility by default', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'screenshot')
          return {
            result: {
              image: 'base64data',
              accessibility: { role: 'WebArea', name: 'Test' },
            },
          }
        return { result: {} }
      })

      const result = await plugin.execute('screenshot', {})
      expect(result.image).toBe('base64data')
      expect(result.accessibility).toEqual({ role: 'WebArea', name: 'Test' })
    })

    test('takes plain screenshot when withLabels=false', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'screenshot') {
          expect((msg.params as any).withLabels).toBe(false)
          return { result: { image: 'base64data' } }
        }
        return { result: {} }
      })

      const result = await plugin.execute('screenshot', { withLabels: false })
      expect(result.image).toBe('base64data')
      expect(result.accessibility).toBeUndefined()
    })
  })

  describe('extract', () => {
    test('extracts and converts HTML to markdown', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'extract')
          return { result: { content: '<h1>Hello</h1><p>World</p>', format: 'html' } }
        return { result: {} }
      })

      const result = await plugin.execute('extract', { format: 'markdown' })
      expect(result.format).toBe('markdown')
      expect(typeof result.content).toBe('string')
      expect((result.content as string)).toContain('Hello')
    })

    test('extracts plain text', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'extract') return { result: { content: 'Hello World', format: 'text' } }
        return { result: {} }
      })

      const result = await plugin.execute('extract', { format: 'text' })
      expect(result.content).toBe('Hello World')
      expect(result.format).toBe('text')
    })
  })

  describe('execute', () => {
    test('runs code and returns output', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'execute')
          return { result: { text: "[return value] 'Example Page'", images: [], isError: false } }
        return { result: {} }
      })

      const result = await plugin.execute('execute', { code: 'return await page.title()' })
      expect(result.output).toContain('Example Page')
    })

    test('returns images from screenshotWithAccessibilityLabels', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'execute')
          return {
            result: {
              text: 'Accessibility snapshot:\n- heading "Hello"',
              images: [{ data: 'base64img', mimeType: 'image/jpeg' }],
              isError: false,
            },
          }
        return { result: {} }
      })

      const result = await plugin.execute('execute', {
        code: 'await screenshotWithAccessibilityLabels({ page })',
      })
      expect(result.output).toContain('heading "Hello"')
      expect((result.images as any[])?.length).toBe(1)
    })

    test('returns execution error without throwing', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'execute') return { error: 'boom' }
        return { result: {} }
      })

      const result = await plugin.execute('execute', { code: 'throw new Error("boom")' })
      expect(result.error).toContain('Execution error: boom')
    })

    test('returns error when executor reports isError', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'execute')
          return { result: { text: 'Error executing code: something broke', images: [], isError: true } }
        return { result: {} }
      })

      const result = await plugin.execute('execute', { code: 'bad code' })
      expect(result.error).toContain('something broke')
    })
  })

  describe('connection', () => {
    test('returns error when relay is unreachable', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { error: 'Connection refused' }
        return { result: {} }
      })

      const result = await plugin.execute('navigate', { url: 'https://example.com' })
      expect(result.error).toContain('Cannot connect to Playwriter relay')
    })

    test('returns error for unknown tool', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        return { result: {} }
      })

      const result = await plugin.execute('unknown_tool', {})
      expect(result.error).toContain('Unknown tool: unknown_tool')
    })
  })

  describe('destroy', () => {
    test('kills bridge on destroy', async () => {
      interceptRpc((msg) => {
        if (msg.method === 'connect') return { result: { url: '', title: '' } }
        if (msg.method === 'isConnected') return { result: { connected: true } }
        if (msg.method === 'close') return { result: {} }
        return { result: {} }
      })

      // Trigger connection
      await plugin.execute('navigate', { url: 'https://example.com' })
      await plugin.destroy()
      expect(mockChild.kill).toHaveBeenCalled()
    })
  })
})
