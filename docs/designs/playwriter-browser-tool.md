# Playwriter Browser Tool

**Status:** Draft
**Date:** 2026-01-29

---

## Goal

Add a `BrowserPlugin` to `@remy/tools` that gives the AI agent browser control via [Playwriter](https://github.com/remorses/playwriter). No database schema changes, no workflow engine, no dedicated UI — just a tool plugin the worker can load.

---

## How Playwriter Works

Playwriter has three components that are already built and maintained externally:

1. **Chrome extension** — user installs it, clicks the icon on a tab to enable control. Uses `chrome.debugger` API to pipe CDP messages.
2. **Relay server** (`playwriter` CLI) — WebSocket server on `localhost:19988` bridging the extension and clients.
3. **Client** — connects to the relay, gets a Playwright `page` object, executes code in a sandboxed session.

The relay and extension are Playwriter's responsibility. We only need to build the client side: a `BrowserPlugin` that connects to the relay and exposes tools to the agent.

### Connection model

```
Agent (tool call) → BrowserPlugin → WebSocket → Playwriter Relay → Chrome Extension → Tab
```

Playwriter provides `playwriter-core` (or direct WebSocket protocol) for programmatic connection. Under the hood it calls `chromium.connectOverCDP()` from `playwright-core` to get a `BrowserContext` and `Page`.

---

## Plugin Design

### Namespace & Tools

The plugin exposes **4 tools** under the `browser` namespace — enough to cover common operations with a raw-execute escape hatch for everything else.

| Tool | Description | Hints |
|------|-------------|-------|
| `browser_navigate` | Navigate to a URL and return page info | — |
| `browser_screenshot` | Take a screenshot with optional accessibility labels | readOnlyHint |
| `browser_extract` | Extract page content as text/markdown | readOnlyHint |
| `browser_execute` | Run arbitrary Playwright code against the page | destructiveHint |

Why this split instead of Playwriter's single `execute` tool:

- `navigate`, `screenshot`, and `extract` are the most common operations and benefit from structured args (easier for the agent, better logging)
- `execute` is the escape hatch — click, type, select, fill forms, intercept network, run JS, etc. LLMs know the Playwright API well
- 4 tools is low context overhead while still giving structured data for the common path

### Tool Definitions

```typescript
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
      'Take a screenshot of the current page. Returns a base64-encoded PNG. Use withLabels to overlay Vimium-style accessibility labels for identifying interactive elements.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to screenshot a specific element' },
        fullPage: { type: 'boolean', default: false },
        withLabels: {
          type: 'boolean',
          default: true,
          description: 'Overlay colored accessibility labels (links=yellow, buttons=orange, inputs=blue)',
        },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'extract',
    description:
      'Extract text content from the page or a specific element. Returns clean text or markdown.',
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
    description: `Execute Playwright code against the current page. The \`page\` variable (Playwright Page) and \`state\` (persistent object across calls) are available in scope. Return a value to include it in the result.

Examples:
  - Click a button: await page.click('button[type="submit"]')
  - Type into input: await page.fill('#email', 'user@example.com')
  - Click by label: await page.click('[aria-ref="A3"]')  // after screenshot with labels
  - Get text: return await page.textContent('.result')
  - Wait for element: await page.waitForSelector('.loaded')
  - Run JS in page: return await page.evaluate(() => document.title)`,
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Playwright code to execute. `page` and `state` are in scope.' },
      },
      required: ['code'],
    },
    annotations: { destructiveHint: true },
  },
]
```

### Configuration

```typescript
import { z } from 'zod'

export const BrowserConfigSchema = z.object({
  /** Playwriter relay host */
  host: z.string().default('localhost'),
  /** Playwriter relay port */
  port: z.number().default(19988),
  /** Auth token for remote relay */
  token: z.string().optional(),
  /** Default operation timeout (ms) */
  timeout: z.number().default(30000),
})

export type BrowserConfig = z.infer<typeof BrowserConfigSchema>
```

Environment variable overrides:

```bash
PLAYWRITER_HOST=localhost
PLAYWRITER_PORT=19988
PLAYWRITER_TOKEN=secret
PLAYWRITER_TIMEOUT=30000
```

### Plugin Implementation

```typescript
import type { ToolPlugin, ToolResult, ToolDefinition } from '@remy/core/types/tool'

export class BrowserPlugin implements ToolPlugin {
  namespace = 'browser'
  tools: ToolDefinition[] = browserTools

  private config!: BrowserConfig
  private session: PlaywriterSession | null = null
  private connectPromise: Promise<void> | null = null

  async init(rawConfig: unknown): Promise<void> {
    // Merge env vars with provided config
    const merged = {
      host: process.env.PLAYWRITER_HOST,
      port: process.env.PLAYWRITER_PORT ? Number(process.env.PLAYWRITER_PORT) : undefined,
      token: process.env.PLAYWRITER_TOKEN,
      timeout: process.env.PLAYWRITER_TIMEOUT ? Number(process.env.PLAYWRITER_TIMEOUT) : undefined,
      ...(rawConfig as Record<string, unknown>),
    }
    this.config = BrowserConfigSchema.parse(merged)
    // No connection here — lazy on first tool call
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    await this.ensureConnected()

    switch (toolName) {
      case 'navigate':
        return this.navigate(args as NavigateArgs)
      case 'screenshot':
        return this.screenshot(args as ScreenshotArgs)
      case 'extract':
        return this.extract(args as ExtractArgs)
      case 'execute':
        return this.executeCode(args as ExecuteArgs)
      default:
        throw new Error(`Unknown tool: ${toolName}`)
    }
  }

  async destroy(): Promise<void> {
    if (this.session) {
      await this.session.close()
      this.session = null
    }
  }

  // --- Connection ---

  private async ensureConnected(): Promise<void> {
    if (this.session?.connected) return
    if (this.connectPromise) return this.connectPromise
    this.connectPromise = this.connect()
    try {
      await this.connectPromise
    } finally {
      this.connectPromise = null
    }
  }

  private async connect(): Promise<void> {
    // Use Playwriter's client API to create a session against the relay
    // This gives us a Playwright `page` object connected to the user's Chrome
    this.session = await createPlaywriterSession({
      host: this.config.host,
      port: this.config.port,
      token: this.config.token,
    })
  }

  // --- Tool handlers ---

  private async navigate(args: NavigateArgs): Promise<ToolResult> {
    const page = this.session!.page
    const response = await page.goto(args.url, {
      waitUntil: args.waitUntil ?? 'load',
      timeout: this.config.timeout,
    })
    return {
      url: page.url(),
      title: await page.title(),
      status: response?.status(),
    }
  }

  private async screenshot(args: ScreenshotArgs): Promise<ToolResult> {
    const page = this.session!.page
    if (args.withLabels !== false) {
      // Use Playwriter's accessibility labels function
      const result = await this.session!.screenshotWithAccessibilityLabels()
      return { image: result.base64, labels: result.labels }
    }
    const buffer = args.selector
      ? await page.locator(args.selector).screenshot()
      : await page.screenshot({ fullPage: args.fullPage ?? false })
    return { image: buffer.toString('base64') }
  }

  private async extract(args: ExtractArgs): Promise<ToolResult> {
    const page = this.session!.page
    const selector = args.selector ?? 'body'
    if (args.format === 'text') {
      const text = await page.locator(selector).innerText()
      return { content: text }
    }
    // For markdown: get HTML then convert
    const html = await page.locator(selector).innerHTML()
    return { content: htmlToMarkdown(html), format: 'markdown' }
  }

  private async executeCode(args: ExecuteArgs): Promise<ToolResult> {
    const result = await this.session!.execute(args.code)
    return { result }
  }
}
```

> **Note:** The `createPlaywriterSession` and `screenshotWithAccessibilityLabels` calls above represent Playwriter's client API. The exact API surface needs to be confirmed against the `playwriter` package at integration time — it may be a direct WebSocket protocol or a higher-level JS client. The pattern will be the same either way.

---

## File Structure

```
packages/tools/src/browser/
├── index.ts           # BrowserPlugin class + tool definitions
├── config.ts          # BrowserConfigSchema
├── types.ts           # Arg types, session interface
└── index.test.ts      # Tests with mock WebSocket
```

### Package exports addition

In `packages/tools/package.json`, add:

```json
{
  "exports": {
    "./browser": "./src/browser/index.ts"
  }
}
```

In `packages/tools/src/index.ts`, add:

```typescript
export { BrowserPlugin } from './browser/index.js'
```

---

## Worker Configuration

The plugin is **opt-in** — not included in `createDefaultPlugins()` since it requires the Playwriter relay and Chrome extension to be running.

### YAML config

```yaml
# ~/.config/remy/worker.yaml
plugins:
  - package: "@remy/tools/browser"
    enabled: true
    config:
      host: localhost
      port: 19988
```

### Programmatic

```typescript
import { BrowserPlugin } from '@remy/tools/browser'

const browser = new BrowserPlugin()
await browser.init({ host: 'localhost', port: 19988 })
```

---

## Connection Lifecycle

```
DISCONNECTED ──(first tool call)──> CONNECTING ──(success)──> CONNECTED
                                        │                        │
                                        │ (timeout/error)        │ (ws close)
                                        v                        v
                                      ERROR ──(next call)──> CONNECTING
```

- Connection is **lazy** — established on the first `execute()` call, not on `init()`
- If the relay is unreachable, the tool returns a clear error: `"Cannot connect to Playwriter relay at localhost:19988. Is it running? Start it with: playwriter relay"`
- If the connection drops mid-session, the next tool call will attempt to reconnect
- `destroy()` cleanly closes the session on worker shutdown

---

## Authentication & Login

The plugin does **not** automate login. The user's existing Chrome sessions are used as-is through the Playwriter extension.

The agent's system prompt should include guidance like:

> When using browser tools, you are controlling a tab in the user's Chrome browser via the Playwriter extension. The user's existing login sessions are available. If you encounter a login page, ask the user to log in manually — do not attempt to enter credentials.

If no tab is enabled in the extension, the tool returns an error prompting the user to click the Playwriter extension icon on the tab they want to control.

---

## Prerequisites (User Setup)

Before the agent can use browser tools, the user needs:

1. **Install Playwriter Chrome extension** — from Chrome Web Store or manually
2. **Install Playwriter CLI** — `bun add -g playwriter`
3. **Start the relay** — `playwriter relay` (runs on `localhost:19988`)
4. **Enable a tab** — click the Playwriter extension icon on the desired tab (icon turns green)

The worker config then enables the `browser` plugin, and the agent can use it.

---

## Error Handling

All errors return a `ToolResult` with an `error` field — no thrown exceptions reach the agent.

| Scenario | Error message |
|----------|--------------|
| Relay not running | `Cannot connect to Playwriter relay at {host}:{port}. Start it with: playwriter relay` |
| No tab enabled | `No browser tab is enabled. Click the Playwriter extension icon on the tab you want to control.` |
| Element not found | `Element not found: {selector}. The page may have changed — take a screenshot to see current state.` |
| Playwright code error | `Execution error: {message}` (from the user's code in `execute`) |
| Operation timeout | `Operation timed out after {timeout}ms` |
| Extension disconnected | `Browser extension disconnected. Re-enable the tab by clicking the Playwriter icon.` |

---

## What This Does Not Include

Intentionally deferred to keep scope minimal:

- **No database tables** — session state lives in-memory on the BrowserPlugin instance
- **No REST API** for browser session management
- **No workflow engine** — the agent's tool-calling loop is the workflow engine
- **No dedicated UI components** — tool results render through the existing tool action card (screenshots display as base64 images)
- **No tab locking** — single-worker assumption for v1. If multiple workers need browser access, add locking later.
- **No managed browser profile** — uses the user's existing Chrome with their sessions

---

## Implementation Steps

1. **Investigate Playwriter's client API** — read the `playwriter` npm package source to understand the exact connection and execution API. Determine whether to use their client directly or implement the WebSocket protocol.
2. **Create `packages/tools/src/browser/`** — config schema, types, plugin class, tool definitions.
3. **Implement connection management** — lazy WebSocket connect, reconnect on drop, timeout handling.
4. **Implement the 4 tool handlers** — navigate, screenshot, extract, execute.
5. **Add package exports** — update `packages/tools/package.json` and `src/index.ts`.
6. **Write tests** — mock the WebSocket/Playwriter session, test each tool handler and error paths.
7. **Test end-to-end** — start relay, enable a tab, load the plugin in a worker, run tool calls through the agent.

---

## References

- [Playwriter GitHub](https://github.com/remorses/playwriter)
- [Playwriter npm](https://www.npmjs.com/package/playwriter)
- [Remy ToolPlugin interface](../../packages/core/src/types/tool.ts)
- [Existing plugins for reference](../../packages/tools/src/)
