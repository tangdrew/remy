/**
 * Browser Plugin
 *
 * Provides browser control via Playwriter relay using playwright-core.
 * Exposes navigate, screenshot, extract, and execute tools.
 *
 * Playwright's WebSocket transport is incompatible with Bun's runtime,
 * so CDP operations run in a persistent Node.js child process (node-bridge.mjs)
 * that communicates via JSON-RPC over stdin/stdout.
 *
 * The bridge auto-starts the Playwriter CDP relay server if none is running,
 * and uses PlaywrightExecutor from playwriter for the execute tool, providing
 * sandbox globals like accessibilitySnapshot, screenshotWithAccessibilityLabels,
 * waitForPageLoad, getCleanHTML, etc.
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core'
import { spawn, type Subprocess } from 'node:child_process'
import { createInterface, type Interface as ReadlineInterface } from 'node:readline'
import path from 'node:path'
import TurndownService from 'turndown'

import { type BrowserConfig, parseBrowserConfig } from './config.js'
import type { ExecuteArgs, ExtractArgs, NavigateArgs, ScreenshotArgs } from './types.js'

export type { BrowserConfig } from './config.js'

const browserTools: ToolDefinition[] = [
  {
    name: 'navigate',
    description: 'Navigate to a URL. Returns the page title, final URL, and status code.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to navigate to' },
        waitUntil: {
          type: 'string',
          enum: ['load', 'domcontentloaded', 'networkidle'],
          default: 'load',
          description: 'When to consider navigation complete',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'screenshot',
    description:
      'Take a screenshot of the current page. Returns a base64-encoded image. When withLabels is true, also returns an accessibility snapshot describing interactive elements on the page.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to screenshot a specific element' },
        fullPage: { type: 'boolean', default: false },
        withLabels: {
          type: 'boolean',
          default: true,
          description: 'Include an accessibility snapshot of the page alongside the screenshot',
        },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'extract',
    description: 'Extract text content from the page or a specific element. Returns clean text or markdown.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', default: 'body', description: 'CSS selector to extract from' },
        format: { type: 'string', enum: ['text', 'markdown'], default: 'markdown' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'execute',
    description: `Execute Playwright code in a sandboxed environment with the following variables in scope:

Context variables:
  - page: default Playwright Page for the active tab
  - context: BrowserContext, access all pages via context.pages()
  - state: persistent object across calls, use to store data/pages

Utility functions:
  - accessibilitySnapshot({ page, search?, showDiffSinceLastCall? }): get page accessibility tree with aria-ref selectors
  - screenshotWithAccessibilityLabels({ page }): screenshot with Vimium-style colored labels on interactive elements
  - waitForPageLoad({ page, timeout? }): smart load detection
  - getCleanHTML({ locator, search? }): cleaned HTML from a locator
  - getCDPSession({ page }): raw Chrome DevTools Protocol access
  - getLocatorStringForElement(locator): stable selector from aria-ref

Use console.log() for output. Use 'return' to include a value in the result.
Use aria-ref selectors to interact with elements: page.locator('aria-ref=e5').click()

Examples:
  - Get page structure: console.log(await accessibilitySnapshot({ page }))
  - Visual snapshot: await screenshotWithAccessibilityLabels({ page })
  - Click by ref: await page.locator('aria-ref=e5').click()
  - Navigate: await page.goto('https://example.com', { waitUntil: 'domcontentloaded' })
  - Fill form: await page.fill('#email', 'user@example.com')
  - Run JS in page: return await page.evaluate(() => document.title)`,
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Playwright code to execute. `page` and `state` are in scope.',
        },
      },
      required: ['code'],
    },
    annotations: { destructiveHint: true },
  },
]

interface PendingCall {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

export class BrowserPlugin implements ToolPlugin {
  namespace = 'browser'
  tools: ToolDefinition[] = browserTools

  private config: BrowserConfig = parseBrowserConfig()
  private bridge: Subprocess | null = null
  private bridgeRl: ReadlineInterface | null = null
  private bridgeReady: Promise<void> | null = null
  private pendingCalls = new Map<number, PendingCall>()
  private nextId = 1
  private connected = false
  private connectPromise: Promise<void> | null = null
  private turndown: TurndownService

  constructor(config?: Partial<BrowserConfig>) {
    if (config) {
      this.config = parseBrowserConfig(config)
    }
    this.turndown = new TurndownService({
      headingStyle: 'atx',
      codeBlockStyle: 'fenced',
    })
  }

  async init(rawConfig: unknown): Promise<void> {
    this.config = parseBrowserConfig(rawConfig)
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    try {
      await this.ensureConnected()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return {
        error: `Cannot connect to Playwriter relay at ${this.config.host}:${this.config.port}. ${message}. Is it running? Start it with: playwriter serve`,
      }
    }

    try {
      switch (toolName) {
        case 'navigate':
          return await this.navigate(args as NavigateArgs)
        case 'screenshot':
          return await this.screenshot(args as ScreenshotArgs)
        case 'extract':
          return await this.extract(args as ExtractArgs)
        case 'execute':
          return await this.executeCode(args as ExecuteArgs)
        default:
          return { error: `Unknown tool: ${toolName}` }
      }
    } catch (err) {
      return this.handleToolError(err)
    }
  }

  async destroy(): Promise<void> {
    if (this.bridge) {
      try {
        await this.rpc('close', {})
      } catch {
        // ignore
      }
      this.bridge.kill()
      this.bridge = null
      this.bridgeRl = null
      this.bridgeReady = null
      this.connected = false
      for (const [, pending] of this.pendingCalls) {
        pending.reject(new Error('Bridge closed'))
      }
      this.pendingCalls.clear()
    }
  }

  // --- Bridge lifecycle ---

  private async ensureBridge(): Promise<void> {
    if (this.bridge && !this.bridge.killed) return
    if (this.bridgeReady) return this.bridgeReady

    this.bridgeReady = this.spawnBridge()
    try {
      await this.bridgeReady
    } finally {
      this.bridgeReady = null
    }
  }

  private spawnBridge(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const bridgePath = path.join(import.meta.dirname, 'node-bridge.mjs')
      const child = spawn('node', [bridgePath], {
        stdio: ['pipe', 'pipe', 'pipe'],
        // Use '/' as cwd so playwriter's screenshotWithAccessibilityLabels
        // writes to /tmp/ instead of creating a tmp folder in the project root
        cwd: '/',
      })

      child.on('error', (err) => {
        reject(new Error(`Failed to start Node.js bridge: ${err.message}`))
      })

      child.on('exit', () => {
        this.bridge = null
        this.bridgeRl = null
        this.connected = false
        for (const [, pending] of this.pendingCalls) {
          pending.reject(new Error('Bridge process exited'))
        }
        this.pendingCalls.clear()
      })

      const rl = createInterface({ input: child.stdout! })
      let readyResolved = false

      rl.on('line', (line: string) => {
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }

        if (!readyResolved && msg.ready) {
          readyResolved = true
          this.bridge = child as unknown as Subprocess
          this.bridgeRl = rl
          resolve()
          return
        }

        const id = msg.id as number
        const pending = this.pendingCalls.get(id)
        if (!pending) return
        this.pendingCalls.delete(id)

        if (msg.error) {
          pending.reject(new Error(msg.error as string))
        } else {
          pending.resolve(msg.result)
        }
      })

      // Timeout for bridge startup
      setTimeout(() => {
        if (!readyResolved) {
          child.kill()
          reject(new Error('Bridge startup timed out'))
        }
      }, 10_000)
    })
  }

  private rpc(method: string, params: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.bridge || this.bridge.killed) {
        return reject(new Error('Bridge not running'))
      }

      const id = this.nextId++
      this.pendingCalls.set(id, { resolve, reject })

      const msg = JSON.stringify({ id, method, params }) + '\n'
        ; (this.bridge as unknown as { stdin: { write: (data: string) => void } }).stdin.write(msg)
    })
  }

  // --- Connection ---

  private async ensureConnected(): Promise<void> {
    await this.ensureBridge()

    if (this.connected) {
      const status = (await this.rpc('isConnected', {})) as { connected: boolean }
      if (status.connected) return
      this.connected = false
    }

    if (this.connectPromise) return this.connectPromise
    this.connectPromise = this.connect()
    try {
      await this.connectPromise
    } finally {
      this.connectPromise = null
    }
  }

  private async connect(): Promise<void> {
    await this.rpc('connect', {
      host: this.config.host,
      port: this.config.port,
      timeout: this.config.timeout,
    })
    this.connected = true
  }

  // --- Tool handlers ---

  private async navigate(args: NavigateArgs): Promise<ToolResult> {
    const result = (await this.rpc('navigate', {
      url: args.url,
      waitUntil: args.waitUntil ?? 'load',
      timeout: this.config.timeout,
    })) as { url: string; title: string; status: number | null }
    return result
  }

  private async screenshot(args: ScreenshotArgs): Promise<ToolResult> {
    const result = (await this.rpc('screenshot', {
      selector: args.selector,
      fullPage: args.fullPage ?? false,
      withLabels: args.withLabels ?? true,
    })) as { image: string; accessibility?: unknown }
    return result
  }

  private async extract(args: ExtractArgs): Promise<ToolResult> {
    const result = (await this.rpc('extract', {
      selector: args.selector ?? 'body',
      format: args.format ?? 'markdown',
    })) as { content: string; format: string }

    // The bridge returns raw HTML for markdown format — convert here
    if (result.format === 'html') {
      return {
        content: this.turndown.turndown(result.content),
        format: 'markdown',
      }
    }

    return result
  }

  private async executeCode(args: ExecuteArgs): Promise<ToolResult> {
    try {
      const result = (await this.rpc('execute', {
        code: args.code,
        timeout: this.config.timeout,
      })) as { text: string; images: Array<{ data: string; mimeType: string }>; isError: boolean }

      if (result.isError) {
        return { error: result.text }
      }

      const toolResult: ToolResult = { output: result.text }
      if (result.images && result.images.length > 0) {
        toolResult.images = result.images
      }
      return toolResult
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { error: `Execution error: ${message}` }
    }
  }

  // --- Error handling ---

  private handleToolError(err: unknown): ToolResult {
    if (!(err instanceof Error)) {
      return { error: String(err) }
    }

    const msg = err.message

    if (msg.includes('Target closed') || msg.includes('Target page, context or browser has been closed')) {
      this.connected = false
      return { error: 'Browser extension disconnected. Re-enable the tab by clicking the Playwriter icon.' }
    }

    if (msg.includes('waiting for locator') || msg.includes('No element matches')) {
      const selectorMatch = msg.match(/locator\('([^']+)'\)/)
      const selector = selectorMatch ? selectorMatch[1] : 'unknown'
      return {
        error: `Element not found: ${selector}. The page may have changed — take a screenshot to see current state.`,
      }
    }

    if (msg.includes('Timeout')) {
      return { error: `Operation timed out after ${this.config.timeout}ms` }
    }

    return { error: msg }
  }
}
