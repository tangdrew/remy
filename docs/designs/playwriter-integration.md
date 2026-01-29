# Playwriter Integration Design

**Status:** Draft - Research Complete
**Date:** 2025-01-18
**Updated:** 2026-01-28 (aligned with post-hub-removal architecture)

---

## 1. Executive Summary

This document specifies the integration of Playwriter (a Playwright-based browser automation tool) into Remy's worker and UI systems. The integration enables AI agents to control browser tabs through the Playwriter Chrome extension, with a task-oriented plugin API (`browser` namespace), lazy WebSocket connection management, and a full-featured UI for monitoring sessions, building workflows, and handling interventions. The design follows Remy's deep module principle: simple tool interfaces hide complex connection management, tab orchestration, and error recovery logic.

> **Architecture Note:** The `packages/hub/`, `packages/web/`, and `packages/client/` packages have been removed. The app server is now `packages/app/` (TanStack Start + Vite). Workers communicate with the app via HTTP polling (not WebSocket). The database has been migrated from SQLite to PostgreSQL, with the schema in `packages/db/`. The BrowserPlugin's internal WebSocket connection to the Playwriter relay is separate from the worker-to-app communication channel.

---

## 2. Architecture Overview

```
+-----------------------------------------------------------------------------+
|                              User's Browser                                  |
|  +------------------------------------------------------------------------+ |
|  |                    Playwriter Chrome Extension                          | |
|  |  +---------------+  +---------------+  +-----------------------------+  | |
|  |  | Tab 1         |  | Tab 2         |  | Background Service Worker   |  | |
|  |  | (enabled)     |  | (disabled)    |  | - Tab registry              |  | |
|  |  | content.js    |  |               |  | - WS connection             |  | |
|  |  +-------+-------+  +---------------+  +-------------+---------------+  | |
|  +----------|--------------------------------------|------------------------+ |
+-------------|--------------------------------------|-------------------------+
              | chrome.runtime                        | WebSocket
              | messages                              |
+-------------v--------------------------------------v-------------------------+
|                         Playwriter Relay Server                              |
|                        (localhost:19988 by default)                          |
|  +------------------------------------------------------------------------+ |
|  |  - Bridges WebSocket <-> clients (workers, extension)                   | |
|  |  - Tracks connected extensions and enabled tabs                         | |
|  |  - Routes commands to correct tab                                       | |
|  |  - Tab-level locking for multi-worker scenarios                         | |
|  +------------------------------------------------------------------------+ |
+-------------------------------------^----------------------------------------+
                                      | WebSocket
                                      |
+-------------------------------------v----------------------------------------+
|                           Worker Runtime (@remy/worker)                      |
|  +-----------------+  +------------------+  +-----------------------------+  |
|  | PluginRegistry  |  | HTTP Polling     |  |         Plugins            |  |
|  +-----------------+  | (to App Server)  |  |  +-----------------------+  |  |
|                       +------------------+  |  |    BrowserPlugin      |  |  |
|                                            |  |  - Lazy WS connection |  |  |
|                                            |  |  - Tab session state  |  |  |
|                                            |  |  - Operation queue    |  |  |
|                                            |  +-----------------------+  |  |
|                                            |  +-----------------------+  |  |
|                                            |  |    FsPlugin           |  |  |
|                                            |  +-----------------------+  |  |
|                                            +-----------------------------+  |
+------------------------------------------------------------------------------+
              |
              | HTTP (register, heartbeat, poll-tasks, submit-result)
              |
+-------------v----------------------------------------------------------------+
|                     App Server (packages/app - TanStack Start)               |
|  +------------------------------------------------------------------------+ |
|  |  Worker API Routes     | Browser Sessions API                          | |
|  |  - /api/workers/*      | - REST endpoints for session management       | |
|  |  AI Agent (Vercel SDK) | - Zero sync for real-time UI updates          | |
|  |  MCP Executor          | - Workflow execution engine                   | |
|  +------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------+
              |
              | Zero CRDT Sync + HTTP/SSE
              |
+-------------v----------------------------------------------------------------+
|                  Web Client (React 19 + TanStack Router + Zero)             |
|  +------------------------------------------------------------------------+ |
|  |  BrowserActionCard | BrowserSessionPanel | WorkflowBuilder              | |
|  |  ExecutionViewer   | BrowserInterventionCard                            | |
|  +------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------+
```

---

## 3. BrowserPlugin Design

### 3.1 Namespace & Tools

The plugin uses the `browser` namespace with task-oriented tools (not raw Playwright passthrough):

| Tool | Description | Hints |
|------|-------------|-------|
| `browser_navigate` | Navigate to URL in enabled tab | - |
| `browser_click` | Click element by selector or accessibility label | destructiveHint |
| `browser_type` | Type text into input element | destructiveHint |
| `browser_select` | Select option from dropdown | destructiveHint |
| `browser_screenshot` | Capture page or element screenshot | readOnlyHint |
| `browser_extract` | Extract text content from page | readOnlyHint |
| `browser_get-page-info` | Get page title, URL, and metadata | readOnlyHint |
| `browser_wait` | Wait for element or navigation | - |
| `browser_evaluate` | Execute JavaScript in page context | destructiveHint |

### 3.2 Tool Definitions

```typescript
export const browserTools: ToolDefinition[] = [
  {
    name: 'navigate',
    description: 'Navigate to a URL in an enabled browser tab',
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
    description: 'Click an element by CSS selector or accessibility label',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector or [label] for accessibility' },
        tabId: { type: 'string' },
        waitForNavigation: { type: 'boolean', default: false }
      },
      required: ['selector']
    },
    annotations: { destructiveHint: true }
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
        clear: { type: 'boolean', default: true }
      },
      required: ['selector', 'text']
    },
    annotations: { destructiveHint: true }
  },
  {
    name: 'screenshot',
    description: 'Take a screenshot with optional accessibility labels overlay',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        selector: { type: 'string', description: 'Element selector (optional)' },
        fullPage: { type: 'boolean', default: false },
        withLabels: { type: 'boolean', default: true, description: 'Include Vimium-style labels' }
      }
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'extract',
    description: 'Extract text content from page or element',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        selector: { type: 'string', default: 'body' },
        format: { type: 'string', enum: ['text', 'markdown', 'html'], default: 'markdown' }
      }
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get-page-info',
    description: 'Get current page information (title, URL, meta)',
    inputSchema: {
      type: 'object',
      properties: { tabId: { type: 'string' } }
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'wait',
    description: 'Wait for element, navigation, or time',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string' },
        state: { type: 'string', enum: ['visible', 'hidden', 'attached', 'detached'], default: 'visible' },
        timeout: { type: 'number', default: 30000 },
        tabId: { type: 'string' }
      },
      required: ['selector']
    }
  },
  {
    name: 'evaluate',
    description: 'Execute JavaScript in page context',
    inputSchema: {
      type: 'object',
      properties: {
        script: { type: 'string', description: 'JavaScript code to execute' },
        tabId: { type: 'string' }
      },
      required: ['script']
    },
    annotations: { destructiveHint: true }
  }
]
```

### 3.3 Configuration Schema

```typescript
// packages/tools/src/browser/config.ts
import { z } from 'zod'  // zod@4.x available in workspace

export const BrowserConfigSchema = z.object({
  /** WebSocket host for Playwriter relay */
  host: z.string().default('localhost'),
  
  /** WebSocket port */
  port: z.number().default(19988),
  
  /** Optional authentication token for remote relay */
  token: z.string().optional(),
  
  /** Auto-enable extension on tabs when navigating */
  autoEnable: z.boolean().default(false),
  
  /** Default timeout for browser operations (ms) */
  defaultTimeout: z.number().default(30000),
  
  /** Include accessibility labels in screenshots by default */
  accessibilityLabels: z.boolean().default(true),
  
  /** Tab isolation mode */
  tabIsolation: z.enum(['shared', 'per-conversation']).default('shared'),
})

export type BrowserConfig = z.infer<typeof BrowserConfigSchema>
```

### 3.4 Error Types

```typescript
export class BrowserError extends Error {
  constructor(
    message: string,
    public code: BrowserErrorCode,
    public retryable: boolean = false
  ) {
    super(message)
    this.name = 'BrowserError'
  }
}

export enum BrowserErrorCode {
  CONNECTION_TIMEOUT = 'CONNECTION_TIMEOUT',      // Relay not responding
  TAB_NOT_ENABLED = 'TAB_NOT_ENABLED',            // User hasn't enabled tab
  ELEMENT_NOT_FOUND = 'ELEMENT_NOT_FOUND',        // Selector didn't match
  EXECUTION_TIMEOUT = 'EXECUTION_TIMEOUT',        // Operation timed out
  TAB_CRASHED = 'TAB_CRASHED',                    // Browser tab crashed
  EXTENSION_DISCONNECTED = 'EXTENSION_DISCONNECTED', // Extension lost connection
  TAB_LOCKED = 'TAB_LOCKED',                      // Another worker has the tab
  SCRIPT_ERROR = 'SCRIPT_ERROR',                  // JavaScript execution failed
}
```

---

## 4. Worker Integration

### 4.1 Plugin Loading

BrowserPlugin is **opt-in** - not included in `createDefaultPlugins()` due to external dependencies (requires Chrome with Playwriter extension). It follows the same `ToolPlugin` interface from `@remy/core/types/tool` as existing plugins (FsPlugin, ShellPlugin, etc.).

**Usage via worker config (YAML):**
```yaml
# ~/.config/remy/worker.yaml
plugins:
  - package: "@remy/tools"
    enabled: true
    config:
      rootPath: /workspace
  - package: "@remy/tools/browser"
    enabled: true
    config:
      host: localhost
      port: 19988
      defaultTimeout: 30000
```

**Or via user plugin file:**
```markdown
<!-- ~/.remy/plugins/browser.md -->
---
plugin: "@remy/tools"
export: BrowserPlugin
enabled: true
config:
  host: localhost
  port: 19988
---
```

**Programmatic usage:**
```typescript
import { BrowserPlugin } from '@remy/tools/browser'

const browserPlugin = new BrowserPlugin()
await browserPlugin.init({
  host: 'localhost',
  port: 19988,
  defaultTimeout: 30000
})
```

**Environment variables:**
```bash
PLAYWRITER_HOST=localhost        # WebSocket host
PLAYWRITER_PORT=19988            # WebSocket port  
PLAYWRITER_TOKEN=secret          # Auth token for remote
PLAYWRITER_AUTO_ENABLE=true      # Auto-enable tabs
```

### 4.2 Connection Lifecycle State Machine

```
+-------------------------------------------------------------+
|                  BrowserPlugin State Machine                 |
+-------------------------------------------------------------+
|                                                              |
|   +---------------+                                          |
|   | DISCONNECTED  |<------------------------------------+    |
|   +-------+-------+                                     |    |
|           | first tool call                             |    |
|           v                                             |    |
|   +---------------+     timeout/error    +-----------+  |    |
|   |  CONNECTING   |--------------------->|   ERROR   |--+    |
|   +-------+-------+                      +-----------+       |
|           | connected                                        |
|           v                                                  |
|   +---------------+                                          |
|   |   CONNECTED   |<-----------------------+                 |
|   +-------+-------+                        |                 |
|           | disconnect/timeout             | reconnect       |
|           v                                |                 |
|   +---------------+     auto-retry        |                 |
|   | DISCONNECTING |------------------------+                 |
|   +---------------+                                          |
|                                                              |
+-------------------------------------------------------------+
```

### 4.3 Lazy Connection Implementation

```typescript
import type { ToolPlugin, ToolResult, ToolDefinition } from '@remy/core/types/tool'

export class BrowserPlugin implements ToolPlugin {
  namespace = 'browser'
  tools: ToolDefinition[] = browserTools  // from §3.2

  private ws: WebSocket | null = null  // Bun built-in WebSocket (no `ws` package)
  private connectionPromise: Promise<void> | null = null
  private config: BrowserConfig
  private session: BrowserSession

  async init(config: unknown): Promise<void> {
    this.config = BrowserConfigSchema.parse(config)
    this.session = { activeTabId: null, enabledTabs: new Map(), pendingOperations: new Map() }
    // NO connection here - lazy on first tool call
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    await this.ensureConnected()
    // ... dispatch to tool handler
  }
  
  private async ensureConnected(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return
    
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
    const url = this.config.token
      ? `wss://${this.config.host}:${this.config.port}?token=${this.config.token}`
      : `ws://${this.config.host}:${this.config.port}`
    
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new BrowserError(
          'Connection timeout - is Playwriter relay running?',
          BrowserErrorCode.CONNECTION_TIMEOUT
        ))
      }, 5000)
      
      this.ws = new WebSocket(url)
      
      this.ws.onopen = () => {
        clearTimeout(timeout)
        resolve()
      }
      
      this.ws.onerror = (err) => {
        clearTimeout(timeout)
        reject(new BrowserError(
          `Failed to connect: ${err}`,
          BrowserErrorCode.CONNECTION_TIMEOUT
        ))
      }
      
      this.ws.onmessage = (event) => this.handleMessage(JSON.parse(event.data))
      this.ws.onclose = () => this.handleDisconnect()
    })
  }
  
  async destroy(): Promise<void> {
    if (this.ws) {
      this.ws.close(1000, 'Worker shutdown')
      this.ws = null
    }
  }
}
```

### 4.4 Multi-Worker Coordination

When multiple workers connect to the same relay:

```
Worker A -----+
              |
Worker B -----+-----> Playwriter Relay -----> Chrome Extension
              |
Worker C -----+
```

**Solution: Tab-Level Locking**

The relay server implements tab locks with TTL:

```typescript
interface TabLock {
  tabId: string
  heldBy: string      // worker connection ID
  acquiredAt: Date
  expiresAt: Date     // auto-release after timeout
}

// BrowserPlugin requests locks before operations
async navigate(args: NavigateArgs): Promise<ToolResult> {
  const lock = await this.requestLock(args.tabId)
  if (!lock.acquired) {
    return {
      error: `Tab locked by another worker until ${lock.expiresAt}`,
      retryAfterMs: lock.retryAfterMs
    }
  }
  try {
    return await this.sendCommand('navigate', args)
  } finally {
    await this.releaseLock(args.tabId)
  }
}
```

### 4.5 Session Modes

| Mode | Description | Use Case |
|------|-------------|----------|
| **shared** (default) | All conversations share tab context | Single-user workflows |
| **per-conversation** | Each conversation gets isolated tabs | Multi-agent scenarios |

```typescript
// Note: The ToolPlugin.execute() interface takes (toolName, args) only.
// Per-conversation tab isolation must be managed via plugin config or
// by embedding conversation context in the tool args from the app layer.
async execute(toolName: string, args: unknown): Promise<ToolResult> {
  await this.ensureConnected()

  // Tab isolation: if a tabId is provided in args, use it;
  // otherwise use the session's active tab
  const tabId = (args as Record<string, unknown>)?.tabId as string | undefined
  return this.executeOnTab(tabId ?? this.session.activeTabId, toolName, args)
}
```

### 4.6 Deployment Modes

| Mode | Configuration | Use Case |
|------|---------------|----------|
| **Local** | `host: localhost, port: 19988` | Development |
| **Remote** | `host: relay.example.com, port: 443, token: $TOKEN` | Production |
| **Headless** | (Future) Headless Chrome + extension | CI/CD |

---

## 5. UI Components

### 5.1 Component Hierarchy

```
packages/app/src/
  components/
    browser/
      BrowserActionCard.tsx       # Displays browser tool results in conversation
      BrowserSessionPanel.tsx     # Session status and tab management
      BrowserInterventionCard.tsx # Human intervention requests
      workflow/
        WorkflowBuilder.tsx       # Visual workflow editor
        ExecutionViewer.tsx       # Real-time execution display
        StepCard.tsx              # Individual workflow step
  routes/
    browser/
      index.tsx                   # Browser automation dashboard
      workflows/
        index.tsx                 # Workflow list
        $workflowId.tsx          # Workflow detail/editor
      executions/
        $executionId.tsx         # Execution viewer
  hooks/
    use-browser-session.ts       # Session state management
    use-browser-workflows.ts     # Workflow queries
    use-browser-executions.ts    # Execution queries
```

### 5.2 BrowserActionCard

Displays browser tool results inline in conversations.

```
+------------------------------------------------------------------------+
| browser_screenshot                                   2.3s     [Expand] |
+------------------------------------------------------------------------+
|  [Screenshot thumbnail with Vimium labels]                             |
|                                                                        |
|  +--+  +--+  +--+  +--+                                               |
|  |A |  |B |  |C |  |D |  ...                                          |
|  +--+  +--+  +--+  +--+                                               |
|                                                                        |
|  Page: Google Search                                                   |
|  URL: https://www.google.com                                          |
+------------------------------------------------------------------------+
```

**Visual Elements:**
- Purple accent color (distinguishes from other tool types)
- Collapsible screenshot preview
- Vimium-style accessibility labels overlay
- Execution time and status

### 5.3 BrowserSessionPanel

Shows active browser session status in sidebar.

```
+---------------------------------------------+
| Browser Session                    [Active] |
+---------------------------------------------+
|                                             |
|  Connected to: localhost:19988              |
|  Extension: v1.2.3                          |
|                                             |
|  ENABLED TABS                               |
|  +---------------------------------------+  |
|  | * google.com/search     [Focus] [x]  |  |
|  |   docs.example.com      [Focus] [x]  |  |
|  +---------------------------------------+  |
|                                             |
|  [Disconnect]                               |
+---------------------------------------------+
```

### 5.4 BrowserInterventionCard

Displayed when agent needs human assistance with browser.

```
+------------------------------------------------------------------------+
| ! Intervention Required                                                 |
+------------------------------------------------------------------------+
|                                                                        |
|  The page is asking for login credentials.                             |
|                                                                        |
|  [Screenshot of login form]                                            |
|                                                                        |
|  Options:                                                              |
|  +--------------------------------------------+                        |
|  | [I'll handle this manually] [Skip] [Cancel workflow] |              |
|  +--------------------------------------------+                        |
|                                                                        |
+------------------------------------------------------------------------+
```

### 5.5 WorkflowBuilder

Visual editor for creating reusable browser automation workflows.

```
+------------------------------------------------------------------------+
| Workflow: Daily News Digest                           [Save] [Run]     |
+------------------------------------------------------------------------+
|                                                                        |
|  STEPS                                          PREVIEW                |
|  +------------------------+                    +--------------------+  |
|  | 1. Navigate            |                    |                    |  |
|  |    news.ycombinator.com|                    | [Live preview      |  |
|  +------------------------+                    |  of current step]  |  |
|           |                                    |                    |  |
|           v                                    |                    |  |
|  +------------------------+                    |                    |  |
|  | 2. Extract             |                    |                    |  |
|  |    .titleline          |                    +--------------------+  |
|  +------------------------+                                            |
|           |                                    VARIABLES                |
|           v                                    +--------------------+  |
|  +------------------------+                    | headlines: []      |  |
|  | 3. For each headline   |                    | currentIndex: 0    |  |
|  |    ...                 |                    +--------------------+  |
|  +------------------------+                                            |
|                                                                        |
|  [+ Add Step]                                                          |
+------------------------------------------------------------------------+
```

### 5.6 ExecutionViewer

Real-time display of workflow execution progress.

```
+------------------------------------------------------------------------+
| Running: Daily News Digest                              [Pause] [Stop] |
+------------------------------------------------------------------------+
|                                                                        |
|  Progress: 3/5 steps                           Elapsed: 12.4s          |
|  [====================>                    ] 60%                       |
|                                                                        |
|  STEP LOG                                                              |
|  +--------------------------------------------------------------------+|
|  | * Navigate to news.ycombinator.com          1.2s                  ||
|  | * Extract headlines (30 items)              0.8s                  ||
|  | > Processing headline 15/30...              [spinner]             ||
|  |   - Open article                                                   ||
|  |   - Extract content                                                ||
|  +--------------------------------------------------------------------+|
|                                                                        |
+------------------------------------------------------------------------+
```

---

## 6. API Reference

### 6.1 Sessions API

#### List Sessions
```
GET /api/browser/sessions
```

Response:
```json
{
  "sessions": [
    {
      "id": "sess_abc123",
      "workerId": "worker_xyz",
      "status": "connected",
      "connectedAt": "2025-01-18T10:30:00Z",
      "tabs": [
        { "id": "tab_1", "url": "https://example.com", "title": "Example", "enabled": true }
      ]
    }
  ]
}
```

#### Get Session Details
```
GET /api/browser/sessions/:sessionId
```

#### Disconnect Session
```
POST /api/browser/sessions/:sessionId/disconnect
```

### 6.2 Workflows API

#### List Workflows
```
GET /api/browser/workflows
```

#### Create Workflow
```
POST /api/browser/workflows
Content-Type: application/json

{
  "name": "Daily News Digest",
  "description": "Fetches top stories from HN",
  "steps": [
    { "type": "navigate", "url": "https://news.ycombinator.com" },
    { "type": "extract", "selector": ".titleline", "variable": "headlines" }
  ]
}
```

#### Get Workflow
```
GET /api/browser/workflows/:workflowId
```

#### Update Workflow
```
PUT /api/browser/workflows/:workflowId
```

#### Delete Workflow
```
DELETE /api/browser/workflows/:workflowId
```

#### Execute Workflow
```
POST /api/browser/workflows/:workflowId/execute
Content-Type: application/json

{
  "variables": { "limit": 10 }
}
```

Response:
```json
{
  "executionId": "exec_def456",
  "status": "running"
}
```

### 6.3 Executions API

#### List Executions
```
GET /api/browser/executions
GET /api/browser/executions?workflowId=wf_abc
GET /api/browser/executions?status=running
```

#### Get Execution Details
```
GET /api/browser/executions/:executionId
```

Response:
```json
{
  "id": "exec_def456",
  "workflowId": "wf_abc123",
  "status": "running",
  "progress": { "current": 3, "total": 5 },
  "startedAt": "2025-01-18T10:35:00Z",
  "steps": [
    { "index": 0, "type": "navigate", "status": "completed", "duration": 1200 },
    { "index": 1, "type": "extract", "status": "completed", "duration": 800 },
    { "index": 2, "type": "loop", "status": "running", "iteration": 15 }
  ]
}
```

#### Cancel Execution
```
POST /api/browser/executions/:executionId/cancel
```

#### Get Execution Screenshots
```
GET /api/browser/executions/:executionId/screenshots
```

### 6.4 Interventions API

#### List Pending Interventions
```
GET /api/browser/interventions?status=pending
```

#### Create Intervention (internal)
```
POST /api/browser/interventions
Content-Type: application/json

{
  "executionId": "exec_def456",
  "stepIndex": 2,
  "type": "login_required",
  "message": "Please log in to continue",
  "screenshotId": "ss_123"
}
```

#### Resolve Intervention
```
POST /api/browser/interventions/:interventionId/resolve
Content-Type: application/json

{
  "action": "continue",
  "data": { "credentials_entered": true }
}
```

#### Cancel Intervention
```
POST /api/browser/interventions/:interventionId/cancel
```

### 6.5 SSE Endpoints

#### Session Updates
```
GET /api/browser/sessions/stream
Accept: text/event-stream
```

Events:
```
event: session_connected
data: {"sessionId": "sess_abc", "workerId": "worker_xyz"}

event: tab_enabled
data: {"sessionId": "sess_abc", "tabId": "tab_1", "url": "https://..."}

event: session_disconnected
data: {"sessionId": "sess_abc", "reason": "worker_shutdown"}
```

#### Execution Progress
```
GET /api/browser/executions/:executionId/stream
Accept: text/event-stream
```

Events:
```
event: step_started
data: {"stepIndex": 2, "type": "extract"}

event: step_completed
data: {"stepIndex": 2, "duration": 800, "result": {...}}

event: intervention_required
data: {"interventionId": "int_xyz", "type": "login_required"}

event: execution_completed
data: {"status": "success", "duration": 15400}
```

---

## 7. Database Schema

### 7.1 Drizzle Schema

**Location:** `packages/db/src/schema.ts` (additions to the shared schema)

The project uses **PostgreSQL** with `drizzle-orm/pg-core`. All timestamps use `timestamp("col", { mode: "string" })` and JSON columns use `jsonb()`. Column names use `snake_case` to match existing conventions.

```typescript
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

// Browser sessions (ephemeral, synced from workers)
export const browserSessions = pgTable('browser_sessions', {
  id: text('id').primaryKey(),
  worker_id: text('worker_id').notNull(),
  status: text('status').notNull().default('connecting'), // connecting, connected, disconnected
  connected_at: timestamp('connected_at', { mode: 'string' }),
  disconnected_at: timestamp('disconnected_at', { mode: 'string' }),
  config: jsonb('config'),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

// Enabled tabs within sessions
export const browserTabs = pgTable('browser_tabs', {
  id: text('id').primaryKey(),
  session_id: text('session_id').notNull().references(() => browserSessions.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  title: text('title'),
  enabled_at: timestamp('enabled_at', { mode: 'string' }).notNull(),
  disabled_at: timestamp('disabled_at', { mode: 'string' }),
  status: text('status').notNull().default('enabled'), // enabled, disabled, crashed
})

// Saved workflows
export const browserWorkflows = pgTable('browser_workflows', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  steps: jsonb('steps').notNull(),
  variables: jsonb('variables'),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
  created_by: text('created_by'),
})

// Workflow executions
export const browserExecutions = pgTable('browser_executions', {
  id: text('id').primaryKey(),
  workflow_id: text('workflow_id').references(() => browserWorkflows.id, { onDelete: 'set null' }),
  session_id: text('session_id').references(() => browserSessions.id),
  status: text('status').notNull().default('pending'), // pending, running, paused, completed, failed, cancelled
  progress_current: integer('progress_current').default(0),
  progress_total: integer('progress_total'),
  variables: jsonb('variables'),
  result: jsonb('result'),
  error: text('error'),
  started_at: timestamp('started_at', { mode: 'string' }),
  completed_at: timestamp('completed_at', { mode: 'string' }),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
}, (table) => ({
  statusIdx: index('idx_browser_executions_status').on(table.status),
}))

// Execution step logs
export const browserExecutionSteps = pgTable('browser_execution_steps', {
  id: text('id').primaryKey(),
  execution_id: text('execution_id').notNull().references(() => browserExecutions.id, { onDelete: 'cascade' }),
  step_index: integer('step_index').notNull(),
  step_type: text('step_type').notNull(),
  status: text('status').notNull().default('pending'), // pending, running, completed, failed, skipped
  input: jsonb('input'),
  output: jsonb('output'),
  error: text('error'),
  duration_ms: integer('duration_ms'),
  started_at: timestamp('started_at', { mode: 'string' }),
  completed_at: timestamp('completed_at', { mode: 'string' }),
})

// Screenshots captured during execution
export const browserScreenshots = pgTable('browser_screenshots', {
  id: text('id').primaryKey(),
  execution_id: text('execution_id').references(() => browserExecutions.id, { onDelete: 'cascade' }),
  step_index: integer('step_index'),
  tab_id: text('tab_id'),
  url: text('url'),
  data: text('data').notNull(), // base64 or file path
  with_labels: boolean('with_labels').default(false),
  captured_at: timestamp('captured_at', { mode: 'string' }).notNull().defaultNow(),
})

// Human intervention requests
export const browserInterventions = pgTable('browser_interventions', {
  id: text('id').primaryKey(),
  execution_id: text('execution_id').notNull().references(() => browserExecutions.id, { onDelete: 'cascade' }),
  step_index: integer('step_index'),
  type: text('type').notNull(), // login_required, captcha, confirmation, error
  status: text('status').notNull().default('pending'), // pending, resolved, cancelled, expired
  message: text('message'),
  screenshot_id: text('screenshot_id').references(() => browserScreenshots.id),
  response: jsonb('response'),
  created_at: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  resolved_at: timestamp('resolved_at', { mode: 'string' }),
  expires_at: timestamp('expires_at', { mode: 'string' }),
}, (table) => ({
  statusIdx: index('idx_browser_interventions_status').on(table.status),
}))
```

After adding to the schema, run:
```bash
bun run --cwd packages/db db:generate   # Generate migration
bun run --cwd packages/db db:push       # Apply to database
```

### 7.2 Zero Schema Updates

**Location:** `packages/app/src/store/zero-schema.ts` - **auto-generated**

The Zero schema is auto-generated from the Drizzle schema by `drizzle-zero`. After adding the browser tables to `packages/db/src/schema.ts`, regenerate:

```bash
bun run --cwd packages/app zero:generate
```

This will automatically add the browser tables to the Zero schema. No manual edits to `zero-schema.ts` are needed.

### 7.3 Entity Relationships

```
browser_sessions 1--* browser_tabs
browser_sessions 1--* browser_executions
browser_workflows 1--* browser_executions
browser_executions 1--* browser_execution_steps
browser_executions 1--* browser_screenshots
browser_executions 1--* browser_interventions
browser_screenshots 1--? browser_interventions
```

---

## 8. Implementation Phases

### Phase 1: Core Plugin

| Task | Location | Priority |
|------|----------|----------|
| Create `packages/tools/src/browser/` structure | `packages/tools/` | P0 |
| Implement `BrowserConfigSchema` | `packages/tools/src/browser/config.ts` | P0 |
| Implement `BrowserPlugin` class with lazy connection | `packages/tools/src/browser/index.ts` | P0 |
| Add basic tools: navigate, click, type, screenshot | `packages/tools/src/browser/` | P0 |
| WebSocket message protocol | `packages/tools/src/browser/connection.ts` | P0 |
| Error types and handling | `packages/tools/src/browser/errors.ts` | P0 |
| Export from `@remy/tools` (add `"./browser"` to package.json exports) | `packages/tools/package.json` + `packages/tools/src/index.ts` | P0 |
| Unit tests with mock WebSocket | `packages/tools/src/browser/index.test.ts` (use `bun test`) | P1 |

**Deliverable:** Working BrowserPlugin that can be loaded by worker.

**File structure:**
```
packages/tools/src/browser/
├── index.ts           # BrowserPlugin class
├── config.ts          # BrowserConfigSchema
├── connection.ts      # WebSocket management
├── errors.ts          # BrowserError, BrowserErrorCode
├── types.ts           # Type definitions
└── index.test.ts      # Unit tests
```

### Phase 2: Plugin Enhancement

| Task | Location | Priority |
|------|----------|----------|
| Add `browser` capability to worker auto-detection | `packages/worker/src/runtime.ts` | P0 |
| Implement session state management | `packages/tools/src/browser/session.ts` | P0 |
| Add remaining tools: extract, select, wait, evaluate | `packages/tools/src/browser/` | P0 |
| Operation queue for concurrent calls | `packages/tools/src/browser/queue.ts` | P1 |
| Tab-level locking protocol | `packages/tools/src/browser/locking.ts` | P1 |
| Integration tests with real relay | `packages/tools/src/browser/integration.test.ts` (use `bun test`) | P1 |

**Deliverable:** BrowserPlugin works with multi-worker safety.

### Phase 3: Database & API

| Task | Location | Priority |
|------|----------|----------|
| Database schema additions (PostgreSQL) | `packages/db/src/schema.ts` | P0 |
| Generate migration | `bun run --cwd packages/db db:generate` | P0 |
| Regenerate Zero schema | `bun run --cwd packages/app zero:generate` | P0 |
| Sessions REST endpoints | `packages/app/src/routes/api/browser/sessions.ts` | P0 |
| Workflows CRUD endpoints | `packages/app/src/routes/api/browser/workflows.ts` | P0 |
| Executions endpoints | `packages/app/src/routes/api/browser/executions.ts` | P0 |
| Interventions endpoints | `packages/app/src/routes/api/browser/interventions.ts` | P0 |
| SSE implementation | `packages/app/src/routes/api/browser/*.stream.ts` | P1 |
| API tests | `packages/app/src/routes/api/browser/__tests__/` (use `vitest`) | P1 |

**Deliverable:** Full REST API for browser automation management.

> **Note:** API routes follow TanStack Start conventions. See existing routes in `packages/app/src/routes/api/workers/` for the pattern. The app uses `vitest` for tests, not `bun test`.

### Phase 4: UI Components

| Task | Location | Priority |
|------|----------|----------|
| BrowserActionCard component | `packages/app/src/components/browser/BrowserActionCard.tsx` | P0 |
| BrowserSessionPanel component | `packages/app/src/components/browser/BrowserSessionPanel.tsx` | P0 |
| BrowserInterventionCard component | `packages/app/src/components/browser/BrowserInterventionCard.tsx` | P0 |
| WorkflowBuilder (basic) | `packages/app/src/components/browser/workflow/` | P1 |
| ExecutionViewer | `packages/app/src/components/browser/ExecutionViewer.tsx` | P1 |
| Browser hooks (Zero queries) | `packages/app/src/hooks/use-browser-*.ts` | P1 |
| Component tests | `packages/app/src/components/browser/__tests__/` (use `vitest`) | P2 |

> **Note:** UI hooks should use Zero queries (via `useQuery` from `@rocicorp/zero`) for real-time data sync, following the pattern in existing hooks. Components use Radix UI + Tailwind CSS 4.

**Deliverable:** UI for viewing and managing browser automation.

### Phase 5: Workflow Engine

| Task | Location | Priority |
|------|----------|----------|
| Workflow step types and validation | `packages/tools/src/browser/workflow/` | P0 |
| Execution engine | `packages/tools/src/browser/workflow/engine.ts` | P0 |
| Variable interpolation | `packages/tools/src/browser/workflow/variables.ts` | P0 |
| Loop and conditional steps | `packages/tools/src/browser/workflow/steps.ts` | P1 |
| Intervention pause/resume | `packages/tools/src/browser/workflow/intervention.ts` | P1 |
| Workflow templates | `packages/app/src/data/browser-workflow-templates.ts` | P2 |

**Deliverable:** Complete workflow execution system.

### Phase 6: Polish & Advanced Features

| Task | Location | Priority |
|------|----------|----------|
| Accessibility labels (Vimium-style) | `packages/tools/src/browser/accessibility.ts` | P1 |
| Screenshot comparison/diff | `packages/tools/src/browser/screenshot.ts` | P2 |
| Network interception hooks | `packages/tools/src/browser/network.ts` | P2 |
| Browser dashboard routes | `packages/app/src/routes/browser/` | P2 |
| End-to-end tests | `packages/app/src/routes/api/browser/__tests__/` | P1 |

**Deliverable:** Production-ready browser integration.

### File Summary

**packages/tools/src/browser/** (Tool Plugin)
```
browser/
├── index.ts              # BrowserPlugin class, exports
├── config.ts             # BrowserConfigSchema (Zod)
├── connection.ts         # WebSocket management
├── session.ts            # Session state
├── errors.ts             # BrowserError, BrowserErrorCode
├── types.ts              # Type definitions
├── queue.ts              # Operation queue
├── locking.ts            # Tab locking protocol
├── accessibility.ts      # Vimium-style labels
├── screenshot.ts         # Screenshot utilities
├── network.ts            # Network interception
├── workflow/
│   ├── index.ts         # Workflow exports
│   ├── engine.ts        # Execution engine
│   ├── steps.ts         # Step types
│   ├── variables.ts     # Variable interpolation
│   └── intervention.ts  # Pause/resume logic
├── README.md            # Documentation
└── index.test.ts        # Unit tests
```

**packages/app/src/** (UI & API)
```
components/browser/
├── BrowserActionCard.tsx
├── BrowserSessionPanel.tsx
├── BrowserInterventionCard.tsx
├── workflow/
│   ├── WorkflowBuilder.tsx
│   ├── ExecutionViewer.tsx
│   └── StepCard.tsx
└── index.ts

routes/
├── api/browser/
│   ├── sessions.ts
│   ├── workflows.ts
│   ├── executions.ts
│   ├── interventions.ts
│   └── *.stream.ts (SSE)
└── browser/
    ├── index.tsx
    ├── workflows/
    │   ├── index.tsx
    │   └── $workflowId.tsx
    └── executions/
        └── $executionId.tsx

hooks/
├── use-browser-session.ts
├── use-browser-workflows.ts
└── use-browser-executions.ts

```

**packages/db/src/** (Database Schema)
```
schema.ts (additions - PostgreSQL tables)
```

**Zero schema** (auto-generated, no manual edits)
```
packages/app/src/store/
└── zero-schema.ts (regenerated via `bun run zero:generate`)
```

---

## 9. Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| **Playwriter extension updates break protocol** | High | Medium | Version negotiation on connect; maintain compatibility layer |
| **Multiple workers fighting for tabs** | Medium | Medium | Tab-level locking with TTL; clear error messages |
| **Browser crashes during automation** | Medium | Low | Crash detection; auto-cleanup; clear recovery path |
| **Screenshots consume too much storage** | Medium | Medium | Aggressive cleanup; TTL on screenshots; compression |
| **WebSocket disconnects mid-operation** | Medium | Medium | Operation timeout; pending operation rejection; reconnect logic |
| **Remote relay security vulnerabilities** | High | Low | Token authentication; TLS required; origin validation |
| **User enables tab then navigates away** | Low | High | Tab change detection; graceful handling |
| **Complex workflows timeout** | Medium | Medium | Per-step timeouts; checkpoint/resume support |
| **Extension not installed** | Low | High | Clear error message with install link |

---

## 10. Open Questions

### Unresolved

| Question | Options | Recommendation |
|----------|---------|----------------|
| **Should relay be bundled with Remy?** | Bundled (simpler setup) vs Separate (independent releases) | Separate - relay has different release cycle |
| **Screenshot storage location?** | Base64 in DB, Local temp files, Cloud storage | Local temp files with TTL for MVP; cloud later |
| **Extension version compatibility?** | Strict match, Semver range, Protocol version | Protocol version negotiation |
| **How to handle popups/new windows?** | Auto-enable, Ignore, Prompt user | Prompt user for MVP |
| **Should workflows be shareable?** | User-only, Team sharing, Public templates | User-only for MVP |

### Decided

| Question | Decision | Rationale |
|----------|----------|-----------|
| Tool passthrough vs task-oriented? | Task-oriented | Simpler for agents; hides Playwright complexity |
| Connection on init vs lazy? | Lazy | Don't require relay for workers that don't use browser |
| Shared vs isolated tabs? | Configurable, default shared | Simple default; per-conversation for advanced |
| Include Vimium labels by default? | Yes | Better for AI to reference elements |

---

## References

- [Playwriter GitHub](https://github.com/remorses/playwriter)
- [Playwright Browser Automation](https://playwright.dev/)
- [WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
- [Remy Tools Package](../../packages/tools/)
- [Remy App Package](../../packages/app/)
- [Remy DB Package](../../packages/db/)
- [Remy Core Types - ToolPlugin](../../packages/core/src/types/tool.ts)
- [Worker Runtime](../../packages/worker/src/runtime.ts)
- [Worker-App Integration](../worker-app-integration.md)
- [Browser Plugin Worker Integration](../browser-plugin-worker-integration.md)
