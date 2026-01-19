# BrowserPlugin Worker Integration Design

## Overview

This document describes how the BrowserPlugin integrates with Remy's worker system, handling the unique challenges of browser automation through the Playwriter Chrome extension.

## Architecture Context

```
┌──────────────────────────────────────────────────────────────────────────┐
│                              User's Browser                               │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │                    Playwriter Chrome Extension                      │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────────┐│  │
│  │  │ Tab 1       │  │ Tab 2       │  │ Background Service Worker   ││  │
│  │  │ (enabled)   │  │ (disabled)  │  │ - Tab registry              ││  │
│  │  │ content.js  │  │             │  │ - WS connection             ││  │
│  │  └──────┬──────┘  └─────────────┘  └──────────────┬──────────────┘│  │
│  └─────────│────────────────────────────────────────│────────────────┘  │
└────────────│────────────────────────────────────────│────────────────────┘
             │                                         │
             │ chrome.runtime messages                 │ WebSocket
             │                                         │
┌────────────▼─────────────────────────────────────────▼────────────────────┐
│                         Playwriter Relay Server                           │
│                        (localhost:19988 by default)                       │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │  - Bridges WebSocket <-> clients                                    │  │
│  │  - Tracks connected extensions                                      │  │
│  │  - Routes commands to correct tab                                   │  │
│  └────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────▲─────────────────────────────────────┘
                                      │
                                      │ WebSocket
                                      │
┌─────────────────────────────────────▼─────────────────────────────────────┐
│                           Worker Runtime                                  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────────────┐   │
│  │ PluginRegistry │  │ Hub Connection │  │        Plugins            │   │
│  └─────────────┘  └─────────────┘  │  ┌─────────────────────────┐   │   │
│                                     │  │      BrowserPlugin      │   │   │
│                                     │  │  - Lazy WS connection   │   │   │
│                                     │  │  - Tab session state    │   │   │
│                                     │  │  - Timeout handling     │   │   │
│                                     │  └─────────────────────────┘   │   │
│                                     │  ┌─────────────────────────┐   │   │
│                                     │  │      FsPlugin           │   │   │
│                                     │  └─────────────────────────┘   │   │
│                                     │  ┌─────────────────────────┐   │   │
│                                     │  │      ShellPlugin        │   │   │
│                                     │  └─────────────────────────┘   │   │
│                                     └─────────────────────────────────┘   │
└───────────────────────────────────────────────────────────────────────────┘
```

## Plugin Loading

### Configuration Schema

BrowserPlugin is configured in `worker.yaml` or via user plugin files:

```yaml
# ~/.config/remy/worker.yaml
plugins:
  - package: '@remy/tools'
    config:
      # ... other tools config

  - package: '@remy/tools/browser'
    enabled: true  # Opt-in, not enabled by default
    config:
      host: localhost
      port: 19988
      token: null  # Optional auth token
      autoEnable: false  # Auto-enable extension on tabs
      defaultTimeout: 30000  # 30s default
```

Or as a user plugin file:

```markdown
---
# ~/.remy/plugins/browser.md
plugin: "@remy/tools"
export: BrowserPlugin
enabled: true
config:
  host: localhost
  port: 19988
  defaultTimeout: 30000
---

# Browser Automation Plugin

Connects to Playwriter Chrome extension for browser automation.
Requires extension to be installed and relay server running.
```

### Loading Behavior

1. **Opt-in by Default**: BrowserPlugin is NOT included in `createDefaultPlugins()` because it requires external dependencies (Chrome extension, relay server)

2. **Explicit Enabling**: Users must explicitly enable it in their worker config:

```typescript
// packages/tools/src/index.ts
export { BrowserPlugin, type BrowserConfig } from './browser/index.js'

// NOT added to createDefaultPlugins - requires explicit configuration
```

3. **Capability Registration**: When enabled, worker registers with `browser` capability:

```typescript
// In WorkerRuntime.getCapabilities()
private getCapabilities(): string[] {
  const caps: string[] = []
  // ... platform capabilities
  if (this.registry?.getPlugin('browser')) caps.push('browser')
  return caps
}
```

## Worker Configuration Addition

```typescript
// packages/tools/src/browser/config.ts
import { z } from 'zod'

export const BrowserConfigSchema = z.object({
  /** WebSocket host for playwriter relay */
  host: z.string().default('localhost'),
  
  /** WebSocket port */
  port: z.number().default(19988),
  
  /** Optional authentication token */
  token: z.string().optional(),
  
  /** Auto-enable extension on new tabs */
  autoEnable: z.boolean().default(false),
  
  /** Default timeout for browser operations (ms) */
  defaultTimeout: z.number().default(30000),
  
  /** Tab isolation mode */
  tabIsolation: z.enum(['shared', 'per-conversation']).default('shared'),
})

export type BrowserConfig = z.infer<typeof BrowserConfigSchema>
```

## Connection Architecture

### WebSocket Connection Lifecycle

```
┌──────────────────────────────────────────────────────────────────┐
│                    BrowserPlugin State Machine                    │
├──────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌─────────────┐                                                 │
│  │ DISCONNECTED│◄────────────────────────────────────────────┐   │
│  └──────┬──────┘                                             │   │
│         │ first tool call                                    │   │
│         ▼                                                    │   │
│  ┌─────────────┐     timeout/error     ┌──────────────┐     │   │
│  │ CONNECTING  │────────────────────► │   ERROR      │─────┘   │
│  └──────┬──────┘                       └──────────────┘         │
│         │ connected                                              │
│         ▼                                                        │
│  ┌─────────────┐                                                │
│  │  CONNECTED  │◄────────────────────┐                          │
│  └──────┬──────┘                     │ reconnect                │
│         │ disconnect/timeout         │                          │
│         ▼                            │                          │
│  ┌─────────────┐     auto-retry     │                          │
│  │DISCONNECTING│────────────────────┘                          │
│  └─────────────┘                                                │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

### Lazy Connection Strategy

```typescript
// packages/tools/src/browser/plugin.ts
export class BrowserPlugin implements ToolPlugin {
  namespace = 'browser'
  
  private ws: WebSocket | null = null
  private connectionPromise: Promise<void> | null = null
  private config: BrowserConfig
  
  async init(config: unknown): Promise<void> {
    this.config = BrowserConfigSchema.parse(config)
    // DO NOT connect here - lazy connection on first tool call
  }
  
  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    // Ensure connected before any operation
    await this.ensureConnected()
    
    switch (toolName) {
      case 'navigate': return this.navigate(args)
      case 'click': return this.click(args)
      // ... other tools
    }
  }
  
  private async ensureConnected(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return
    
    // Deduplicate connection attempts
    if (this.connectionPromise) {
      return this.connectionPromise
    }
    
    this.connectionPromise = this.connect()
    try {
      await this.connectionPromise
    } finally {
      this.connectionPromise = null
    }
  }
  
  private async connect(): Promise<void> {
    const url = `ws://${this.config.host}:${this.config.port}`
    
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Connection timeout - is Playwriter relay running?'))
      }, 5000)
      
      this.ws = new WebSocket(url)
      
      this.ws.onopen = () => {
        clearTimeout(timeout)
        if (this.config.token) {
          this.ws!.send(JSON.stringify({ type: 'auth', token: this.config.token }))
        }
        resolve()
      }
      
      this.ws.onerror = (err) => {
        clearTimeout(timeout)
        reject(new Error(`Failed to connect to Playwriter: ${err}`))
      }
    })
  }
  
  async destroy(): Promise<void> {
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
  }
}
```

## Session Management

### Design Decision: Connection-Level Sessions

Each WebSocket connection represents a session. State is managed at the connection level, not per-tool-call.

```typescript
interface BrowserSession {
  /** Currently active tab ID */
  activeTabId: string | null
  
  /** Tabs enabled in this session */
  enabledTabs: Map<string, TabInfo>
  
  /** Pending operations awaiting response */
  pendingOperations: Map<string, PendingOperation>
  
  /** Screenshot cache for deduplication */
  screenshotCache: Map<string, { data: string; timestamp: number }>
}

interface TabInfo {
  id: string
  url: string
  title: string
  enabledAt: Date
}
```

### State Isolation Modes

Two modes for tab access:

1. **Shared Mode** (default): All tool calls share the same tab context
   - Simpler mental model
   - Suitable for single-conversation workflows
   - Risk: concurrent operations may interfere

2. **Per-Conversation Mode**: Each conversation gets isolated tab context
   - More complex but safer for multi-agent scenarios
   - Requires conversation ID passed through tool context

```typescript
// In execute(), check isolation mode
async execute(toolName: string, args: unknown, context?: ToolContext): Promise<ToolResult> {
  await this.ensureConnected()
  
  if (this.config.tabIsolation === 'per-conversation' && context?.conversationId) {
    // Use conversation-specific tab
    const tabId = this.conversationTabs.get(context.conversationId)
    // ... route to specific tab
  }
}
```

### Conversation End Cleanup

Cleanup is triggered by:
1. Worker shutdown (`destroy()`)
2. Explicit session end (if per-conversation mode)
3. Idle timeout (no operations for N minutes)

```typescript
async destroy(): Promise<void> {
  // Close all tracked tabs if autoEnable was used
  if (this.config.autoEnable) {
    for (const tab of this.session.enabledTabs.values()) {
      await this.disableTab(tab.id)
    }
  }
  
  // Close WebSocket
  if (this.ws) {
    this.ws.close(1000, 'Worker shutdown')
    this.ws = null
  }
}
```

## Multi-Worker Scenarios

### Challenge: Multiple Workers, One Browser

When multiple workers connect to the same Playwriter relay:

```
Worker A ─────┐
              │
Worker B ─────┼───► Playwriter Relay ───► Chrome Extension
              │
Worker C ─────┘
```

### Solution: Tab-Level Locking

The Playwriter relay server should implement tab-level locking:

```typescript
// Playwriter relay server (separate codebase)
interface TabLock {
  tabId: string
  heldBy: string  // worker connection ID
  acquiredAt: Date
  expiresAt: Date  // auto-release after timeout
}
```

BrowserPlugin requests locks before operations:

```typescript
async navigate(args: NavigateArgs): Promise<ToolResult> {
  // 1. Request tab lock
  const lockResult = await this.requestLock(args.tabId)
  if (!lockResult.acquired) {
    return {
      error: `Tab locked by another worker until ${lockResult.expiresAt}`,
      retryAfterMs: lockResult.retryAfterMs
    }
  }
  
  try {
    // 2. Execute operation
    await this.sendCommand('navigate', args)
    return { success: true }
  } finally {
    // 3. Release lock
    await this.releaseLock(args.tabId)
  }
}
```

### Concurrent Tool Calls Within Worker

For concurrent calls from the SAME worker (e.g., batch operations):

```typescript
// Internal operation queue per tab
private operationQueues = new Map<string, OperationQueue>()

async executeOnTab(tabId: string, operation: () => Promise<any>): Promise<any> {
  let queue = this.operationQueues.get(tabId)
  if (!queue) {
    queue = new OperationQueue()
    this.operationQueues.set(tabId, queue)
  }
  
  // Operations on same tab are serialized
  return queue.enqueue(operation)
}
```

## Lifecycle Events

### Worker Startup

```
1. WorkerRuntime.start()
   │
   ├── loadConfig()
   │
   ├── loadPlugins() // or use provided plugins
   │   └── BrowserPlugin loaded if configured
   │       └── plugin.init(config) called
   │           └── Config validated, NO connection yet
   │
   ├── registry.register(browserPlugin)
   │   └── Tools indexed: browser_navigate, browser_click, etc.
   │
   └── sendRegistration()
       └── capabilities: ['browser', ...]
```

### First Tool Execution

```
1. Hub sends: { type: 'tool.call', tool: 'browser_navigate', ... }
   │
   └── WorkerRuntime.handleToolCall()
       │
       └── registry.execute('browser_navigate', args)
           │
           └── BrowserPlugin.execute('navigate', args)
               │
               ├── ensureConnected()  // FIRST CONNECTION
               │   └── connect() → WebSocket handshake
               │
               └── navigate() → send command → await response
```

### Worker Shutdown

```
1. SIGINT/SIGTERM received
   │
   └── WorkerRuntime.stop()
       │
       ├── Wait for active tool calls (10s timeout)
       │   └── Cancel remaining calls
       │
       ├── registry.destroy()
       │   └── BrowserPlugin.destroy()
       │       ├── Close open tabs (if autoEnable)
       │       ├── Clear session state
       │       └── ws.close()
       │
       └── connection.disconnect()
```

## Error Recovery

### Extension Disconnected Mid-Operation

```typescript
private async sendCommand<T>(type: string, payload: any): Promise<T> {
  const id = generateId()
  
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      this.pendingOperations.delete(id)
      reject(new Error(`Operation timed out: ${type}`))
    }, this.config.defaultTimeout)
    
    this.pendingOperations.set(id, { resolve, reject, timeout })
    
    // Handle disconnection during operation
    const handleClose = () => {
      clearTimeout(timeout)
      this.pendingOperations.delete(id)
      reject(new Error('Extension disconnected during operation'))
    }
    
    this.ws!.addEventListener('close', handleClose, { once: true })
    
    try {
      this.ws!.send(JSON.stringify({ id, type, ...payload }))
    } catch (err) {
      clearTimeout(timeout)
      this.pendingOperations.delete(id)
      reject(new Error(`Failed to send command: ${err}`))
    }
  })
}
```

### Browser Crashed

The Playwriter extension detects tab crashes and reports to relay:

```typescript
// Handle incoming messages
private handleMessage(data: any): void {
  switch (data.type) {
    case 'tab_crashed':
      // Mark tab as unavailable
      this.session.enabledTabs.delete(data.tabId)
      // Reject any pending operations on this tab
      for (const [id, op] of this.pendingOperations) {
        if (op.tabId === data.tabId) {
          op.reject(new Error('Tab crashed'))
          this.pendingOperations.delete(id)
        }
      }
      break
      
    case 'extension_disconnected':
      // All tabs gone
      this.session.enabledTabs.clear()
      this.ws?.close()
      break
  }
}
```

### Worker Restarted

On worker restart:
1. New WebSocket connection established
2. Previous session state is lost (by design)
3. Agent must re-navigate to desired pages
4. No automatic tab recovery (too complex, prone to inconsistency)

```typescript
// No persistence of browser state across restarts
// Agent instructions should include:
// "If browser connection is lost, re-navigate to the target page"
```

## Deployment Modes

### 1. Local Worker + Local Browser (Development)

```
┌─────────────────────────────────────────┐
│            Developer Machine            │
│  ┌─────────────┐  ┌─────────────────┐  │
│  │   Worker    │  │     Chrome      │  │
│  │ (bun dev)   │  │  + Playwriter   │  │
│  └──────┬──────┘  └────────┬────────┘  │
│         │                   │           │
│         │   WebSocket       │           │
│         └──────┬────────────┘           │
│                │                        │
│         ┌──────▼──────┐                │
│         │   Relay     │                │
│         │ (localhost) │                │
│         └─────────────┘                │
└─────────────────────────────────────────┘
```

Configuration:
```yaml
plugins:
  - package: '@remy/tools/browser'
    config:
      host: localhost
      port: 19988
```

### 2. Remote Worker + User Browser (Production)

For remote workers to control a user's browser, the relay must be accessible:

```
┌─────────────────────────────────────────┐
│             Cloud / Server              │
│  ┌─────────────┐                       │
│  │   Worker    │                       │
│  └──────┬──────┘                       │
└─────────│───────────────────────────────┘
          │
          │ WebSocket (wss://relay.example.com)
          │
┌─────────▼───────────────────────────────┐
│           Relay Service                 │
│  ┌─────────────────────────────────┐   │
│  │  relay.example.com:443          │   │
│  │  - Token auth                   │   │
│  │  - Rate limiting               │   │
│  │  - Connection routing          │   │
│  └─────────────────────────────────┘   │
└─────────────────────▲───────────────────┘
                      │
                      │ WebSocket (wss://)
                      │
┌─────────────────────│───────────────────┐
│          User's Machine                 │
│  ┌─────────────────▼────────────────┐  │
│  │            Chrome                 │  │
│  │  + Playwriter (configured for    │  │
│  │    relay.example.com)            │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

Configuration:
```yaml
plugins:
  - package: '@remy/tools/browser'
    config:
      host: relay.example.com
      port: 443
      token: ${PLAYWRITER_TOKEN}  # Required for remote
```

Security considerations:
- **Token authentication**: Required for remote deployments
- **TLS**: Must use wss:// for remote connections
- **Origin validation**: Relay validates extension origin
- **Rate limiting**: Prevent abuse

### 3. Headless/CI Scenarios (Future)

For automated testing without user interaction:

```
┌─────────────────────────────────────────┐
│              CI Environment             │
│  ┌─────────────┐  ┌─────────────────┐  │
│  │   Worker    │  │  Headless       │  │
│  │             │  │  Chrome         │  │
│  └──────┬──────┘  │  + Playwriter   │  │
│         │         └────────┬────────┘  │
│         │                   │           │
│         └──────┬────────────┘           │
│                │                        │
│         ┌──────▼──────┐                │
│         │   Relay     │                │
│         └─────────────┘                │
└─────────────────────────────────────────┘
```

This mode would require:
- Playwriter extension compatible with headless Chrome
- Auto-enable without user click
- Pre-configured authentication

## Security Considerations

### 1. Localhost Binding (Default)

```typescript
// Default config binds to localhost only
const defaultConfig: BrowserConfig = {
  host: 'localhost',
  port: 19988,
  // ...
}
```

This prevents external network access to the relay.

### 2. Token Authentication

```typescript
// Required for remote deployments
async connect(): Promise<void> {
  const url = this.config.token
    ? `wss://${this.config.host}:${this.config.port}?token=${this.config.token}`
    : `ws://${this.config.host}:${this.config.port}`
  
  // ... connection logic
}
```

### 3. Content Security

BrowserPlugin should:
- Never extract passwords or sensitive form data
- Redact credit card numbers in screenshots
- Respect robots.txt for automated navigation
- Rate limit requests to external sites

```typescript
// Sensitive data detection in extract tool
async extract(args: ExtractArgs): Promise<ToolResult> {
  const content = await this.sendCommand('extract', args)
  
  // Redact sensitive patterns
  return {
    content: redactSensitiveData(content.text),
    redacted: content.hadSensitiveData
  }
}
```

### 4. Tab Permissions

Extension should only allow control of tabs the user explicitly enables:

```typescript
// Extension enforces this, but plugin also validates
async navigate(args: NavigateArgs): Promise<ToolResult> {
  const tab = this.session.enabledTabs.get(args.tabId)
  if (!tab) {
    return {
      error: 'Tab not enabled for automation. User must click extension icon on tab.'
    }
  }
  // ... proceed
}
```

## Tool Definition Summary

```typescript
export const browserTools: ToolDefinition[] = [
  {
    name: 'navigate',
    description: 'Navigate to a URL in an enabled tab',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to navigate to' },
        tabId: { type: 'string', description: 'Tab ID (optional, uses active tab)' },
        waitFor: { 
          type: 'string', 
          enum: ['load', 'domcontentloaded', 'networkidle'],
          default: 'load'
        }
      },
      required: ['url']
    }
  },
  {
    name: 'click',
    description: 'Click an element by CSS selector',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector' },
        tabId: { type: 'string' },
        waitForNavigation: { type: 'boolean', default: false }
      },
      required: ['selector']
    }
  },
  {
    name: 'type',
    description: 'Type text into an input element',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector for input' },
        text: { type: 'string', description: 'Text to type' },
        tabId: { type: 'string' },
        clear: { type: 'boolean', default: true, description: 'Clear existing value first' }
      },
      required: ['selector', 'text']
    }
  },
  {
    name: 'screenshot',
    description: 'Take a screenshot of the page or element',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        selector: { type: 'string', description: 'CSS selector for element (optional)' },
        fullPage: { type: 'boolean', default: false }
      }
    },
    annotations: {
      readOnlyHint: true
    }
  },
  {
    name: 'extract',
    description: 'Extract text content from page or element',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        selector: { type: 'string', description: 'CSS selector (optional, defaults to body)' },
        format: { 
          type: 'string', 
          enum: ['text', 'markdown', 'html'],
          default: 'markdown'
        }
      }
    },
    annotations: {
      readOnlyHint: true
    }
  },
  {
    name: 'list_tabs',
    description: 'List all tabs enabled for automation',
    inputSchema: {
      type: 'object',
      properties: {}
    },
    annotations: {
      readOnlyHint: true
    }
  },
  {
    name: 'wait',
    description: 'Wait for an element or condition',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to wait for' },
        tabId: { type: 'string' },
        state: {
          type: 'string',
          enum: ['visible', 'hidden', 'attached', 'detached'],
          default: 'visible'
        },
        timeout: { type: 'number', default: 30000 }
      },
      required: ['selector']
    }
  }
]
```

## Implementation Checklist

- [ ] Create `packages/tools/src/browser/` directory structure
- [ ] Implement `BrowserConfigSchema` with Zod validation
- [ ] Implement `BrowserPlugin` class with lazy connection
- [ ] Add session management with tab tracking
- [ ] Implement operation queue for concurrent calls
- [ ] Add error recovery handlers
- [ ] Export from `packages/tools/src/index.ts`
- [ ] Add worker capability registration
- [ ] Write unit tests with mock WebSocket
- [ ] Write integration tests with real relay
- [ ] Document user plugin configuration
- [ ] Create example workflow with browser tools

## Open Questions

1. **Should relay server be bundled with Remy or separate project?**
   - Pro bundling: Simpler setup for users
   - Pro separate: Independent release cycle, lighter worker package

2. **How to handle extension version mismatches?**
   - Version negotiation on connection?
   - Strict version requirement in plugin config?

3. **Should we support multiple browsers (Firefox)?**
   - Initial focus on Chrome only
   - Abstract protocol to allow future extension

4. **Screenshot storage and cleanup?**
   - Store in temp dir with TTL?
   - Return base64 directly?
   - Upload to hub for persistence?
