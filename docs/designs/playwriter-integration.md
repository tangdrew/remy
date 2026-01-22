# Playwriter Integration Design

**Status:** Draft - Research Complete  
**Date:** 2025-01-18

---

## 1. Executive Summary

This document specifies the integration of Playwriter (a Playwright-based browser automation tool) into Remy's worker and UI systems. The integration enables AI agents to control browser tabs through the Playwriter Chrome extension, with a task-oriented plugin API (`browser.*` namespace), lazy WebSocket connection management, and a full-featured UI for monitoring sessions, building workflows, and handling interventions. The design follows Remy's deep module principle: simple tool interfaces hide complex connection management, tab orchestration, and error recovery logic.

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
|                           Worker Runtime                                     |
|  +-----------------+  +------------------+  +-----------------------------+  |
|  | PluginRegistry  |  | Hub Connection   |  |         Plugins            |  |
|  +-----------------+  +------------------+  |  +-----------------------+  |  |
|                                            |  |    BrowserPlugin      |  |  |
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
              | Hub WebSocket
              |
+-------------v----------------------------------------------------------------+
|                              Hub / App Server                                |
|  +------------------------------------------------------------------------+ |
|  |  Browser Sessions API                                                   | |
|  |  - REST endpoints for session management                                | |
|  |  - SSE for real-time updates                                            | |
|  |  - Workflow execution engine                                            | |
|  +------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------+
              |
              | HTTP/SSE
              |
+-------------v----------------------------------------------------------------+
|                              Web Client (React)                              |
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
| `browser_getPageInfo` | Get page title, URL, and metadata | readOnlyHint |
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
    name: 'getPageInfo',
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
import { z } from 'zod'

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

BrowserPlugin is **opt-in** - not included in default plugins due to external dependencies (requires Chrome with Playwriter extension).

**Usage in application code:**
```typescript
// packages/app/src/routes/api/workers/register.ts
import { createBrowserPlugin } from '@remy/tools/browser'

// Register plugin when worker enables browser capability
const browserPlugin = createBrowserPlugin({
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
export class BrowserPlugin implements ToolPlugin {
  namespace = 'browser'
  
  private ws: WebSocket | null = null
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
async execute(toolName: string, args: unknown, context?: ToolContext): Promise<ToolResult> {
  await this.ensureConnected()
  
  if (this.config.tabIsolation === 'per-conversation' && context?.conversationId) {
    const tabId = this.conversationTabs.get(context.conversationId)
    return this.executeOnTab(tabId, toolName, args)
  }
  
  return this.executeOnTab(this.session.activeTabId, toolName, args)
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

**Location:** `packages/app/src/db/schema.ts` (additions)

```typescript
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

// Browser sessions (ephemeral, synced from workers)
export const browserSessions = sqliteTable('browser_sessions', {
  id: text('id').primaryKey(),
  workerId: text('worker_id').notNull(),
  status: text('status').notNull().default('connecting'), // connecting, connected, disconnected
  connectedAt: text('connected_at'),
  disconnectedAt: text('disconnected_at'),
  config: text('config', { mode: 'json' }),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
})

// Enabled tabs within sessions
export const browserTabs = sqliteTable('browser_tabs', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => browserSessions.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  title: text('title'),
  enabledAt: text('enabled_at').notNull(),
  disabledAt: text('disabled_at'),
  status: text('status').notNull().default('enabled'), // enabled, disabled, crashed
})

// Saved workflows
export const browserWorkflows = sqliteTable('browser_workflows', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  steps: text('steps', { mode: 'json' }).notNull(),
  variables: text('variables', { mode: 'json' }),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  createdBy: text('created_by'),
})

// Workflow executions
export const browserExecutions = sqliteTable('browser_executions', {
  id: text('id').primaryKey(),
  workflowId: text('workflow_id').references(() => browserWorkflows.id, { onDelete: 'set null' }),
  sessionId: text('session_id').references(() => browserSessions.id),
  status: text('status').notNull().default('pending'), // pending, running, paused, completed, failed, cancelled
  progressCurrent: integer('progress_current').default(0),
  progressTotal: integer('progress_total'),
  variables: text('variables', { mode: 'json' }),
  result: text('result', { mode: 'json' }),
  error: text('error'),
  startedAt: text('started_at'),
  completedAt: text('completed_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
})

// Execution step logs
export const browserExecutionSteps = sqliteTable('browser_execution_steps', {
  id: text('id').primaryKey(),
  executionId: text('execution_id').notNull().references(() => browserExecutions.id, { onDelete: 'cascade' }),
  stepIndex: integer('step_index').notNull(),
  stepType: text('step_type').notNull(),
  status: text('status').notNull().default('pending'), // pending, running, completed, failed, skipped
  input: text('input', { mode: 'json' }),
  output: text('output', { mode: 'json' }),
  error: text('error'),
  durationMs: integer('duration_ms'),
  startedAt: text('started_at'),
  completedAt: text('completed_at'),
})

// Screenshots captured during execution
export const browserScreenshots = sqliteTable('browser_screenshots', {
  id: text('id').primaryKey(),
  executionId: text('execution_id').references(() => browserExecutions.id, { onDelete: 'cascade' }),
  stepIndex: integer('step_index'),
  tabId: text('tab_id'),
  url: text('url'),
  data: text('data').notNull(), // base64 or file path
  withLabels: integer('with_labels', { mode: 'boolean' }).default(false),
  capturedAt: text('captured_at').notNull().default(sql`CURRENT_TIMESTAMP`),
})

// Human intervention requests
export const browserInterventions = sqliteTable('browser_interventions', {
  id: text('id').primaryKey(),
  executionId: text('execution_id').notNull().references(() => browserExecutions.id, { onDelete: 'cascade' }),
  stepIndex: integer('step_index'),
  type: text('type').notNull(), // login_required, captcha, confirmation, error
  status: text('status').notNull().default('pending'), // pending, resolved, cancelled, expired
  message: text('message'),
  screenshotId: text('screenshot_id').references(() => browserScreenshots.id),
  response: text('response', { mode: 'json' }),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  resolvedAt: text('resolved_at'),
  expiresAt: text('expires_at'),
})
```

### 7.2 Zero Schema Updates

**Location:** `packages/app/src/store/zero-schema.ts` (additions)

```typescript
// Add to zero schema for real-time sync
const browserSessionsTable = {
  name: "browserSessions",
  columns: {
    id: { type: "string", optional: false },
    worker_id: { type: "string", optional: false },
    status: { type: "string", optional: false },
    connected_at: { type: "string", optional: true },
  },
  primaryKey: ["id"],
} as const;

const browserWorkflowsTable = {
  name: "browserWorkflows", 
  columns: {
    id: { type: "string", optional: false },
    name: { type: "string", optional: false },
    steps: { type: "json", optional: false },
    created_at: { type: "string", optional: true },
  },
  primaryKey: ["id"],
} as const;

const browserExecutionsTable = {
  name: "browserExecutions",
  columns: {
    id: { type: "string", optional: false },
    workflow_id: { type: "string", optional: true },
    status: { type: "string", optional: false },
    progress_current: { type: "number", optional: true },
    progress_total: { type: "number", optional: true },
  },
  primaryKey: ["id"],
} as const;

const browserInterventionsTable = {
  name: "browserInterventions",
  columns: {
    id: { type: "string", optional: false },
    execution_id: { type: "string", optional: false },
    type: { type: "string", optional: false },
    status: { type: "string", optional: false },
    message: { type: "string", optional: true },
  },
  primaryKey: ["id"],
} as const;
```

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

### Phase 1: Core Plugin (Week 1-2)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| Create `packages/tools/src/browser/` structure | `packages/tools/` | 0.5d | P0 |
| Implement `BrowserConfigSchema` | `packages/tools/src/browser/config.ts` | 0.5d | P0 |
| Implement `BrowserPlugin` class with lazy connection | `packages/tools/src/browser/index.ts` | 2d | P0 |
| Add basic tools: navigate, click, type, screenshot | `packages/tools/src/browser/` | 2d | P0 |
| WebSocket message protocol | `packages/tools/src/browser/connection.ts` | 1d | P0 |
| Error types and handling | `packages/tools/src/browser/errors.ts` | 1d | P0 |
| Export from `@remy/tools` | `packages/tools/src/index.ts` | 0.5d | P0 |
| Unit tests with mock WebSocket | `packages/tools/src/browser/index.test.ts` | 1d | P1 |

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

### Phase 2: Plugin Enhancement (Week 2-3)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| Add `browser` capability to tool export | `packages/tools/src/browser/index.ts` | 0.5d | P0 |
| Implement session state management | `packages/tools/src/browser/session.ts` | 1d | P0 |
| Add remaining tools: extract, select, wait, evaluate | `packages/tools/src/browser/` | 1.5d | P0 |
| Operation queue for concurrent calls | `packages/tools/src/browser/queue.ts` | 1d | P1 |
| Tab-level locking protocol | `packages/tools/src/browser/locking.ts` | 1d | P1 |
| Integration tests with real relay | `packages/tools/src/browser/integration.test.ts` | 2d | P1 |
| Plugin documentation | `packages/tools/src/browser/README.md` | 0.5d | P1 |

**Deliverable:** BrowserPlugin works with multi-worker safety.

### Phase 3: Database & API (Week 3-4)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| Database schema additions | `packages/app/src/db/schema.ts` | 1d | P0 |
| Zero schema updates | `packages/app/src/store/zero-schema.ts` | 0.5d | P0 |
| Sessions REST endpoints | `packages/app/src/routes/api/browser/sessions.ts` | 1d | P0 |
| Workflows CRUD endpoints | `packages/app/src/routes/api/browser/workflows.ts` | 1.5d | P0 |
| Executions endpoints | `packages/app/src/routes/api/browser/executions.ts` | 1d | P0 |
| Interventions endpoints | `packages/app/src/routes/api/browser/interventions.ts` | 1d | P0 |
| SSE implementation | `packages/app/src/routes/api/browser/*.stream.ts` | 1d | P1 |
| API tests | `packages/app/src/routes/api/browser/__tests__/` | 1d | P1 |

**Deliverable:** Full REST API for browser automation management.

### Phase 4: UI Components (Week 4-5)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| BrowserActionCard component | `packages/app/src/components/browser/BrowserActionCard.tsx` | 1d | P0 |
| BrowserSessionPanel component | `packages/app/src/components/browser/BrowserSessionPanel.tsx` | 1d | P0 |
| BrowserInterventionCard component | `packages/app/src/components/browser/BrowserInterventionCard.tsx` | 1d | P0 |
| WorkflowBuilder (basic) | `packages/app/src/components/browser/workflow/` | 2d | P1 |
| ExecutionViewer | `packages/app/src/components/browser/ExecutionViewer.tsx` | 1.5d | P1 |
| Browser hooks | `packages/app/src/hooks/use-browser-*.ts` | 1d | P1 |
| Component tests | `packages/app/src/components/browser/__tests__/` | 1d | P2 |

**Deliverable:** UI for viewing and managing browser automation.

### Phase 5: Workflow Engine (Week 5-6)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| Workflow step types and validation | `packages/tools/src/browser/workflow/` | 1d | P0 |
| Execution engine | `packages/tools/src/browser/workflow/engine.ts` | 2d | P0 |
| Variable interpolation | `packages/tools/src/browser/workflow/variables.ts` | 1d | P0 |
| Loop and conditional steps | `packages/tools/src/browser/workflow/steps.ts` | 1.5d | P1 |
| Intervention pause/resume | `packages/tools/src/browser/workflow/intervention.ts` | 1d | P1 |
| Workflow templates | `packages/app/src/data/browser-workflow-templates.ts` | 1d | P2 |

**Deliverable:** Complete workflow execution system.

### Phase 6: Polish & Advanced Features (Week 6-7)

| Task | Location | Effort | Priority |
|------|----------|--------|----------|
| Accessibility labels (Vimium-style) | `packages/tools/src/browser/accessibility.ts` | 1d | P1 |
| Screenshot comparison/diff | `packages/tools/src/browser/screenshot.ts` | 1d | P2 |
| Network interception hooks | `packages/tools/src/browser/network.ts` | 1d | P2 |
| Browser routes | `packages/app/src/routes/browser/` | 1d | P2 |
| Documentation | `packages/tools/src/browser/README.md` | 1d | P1 |
| End-to-end tests | `packages/app/src/lib/integration.test.ts` | 2d | P1 |

**Deliverable:** Production-ready browser integration.

### Total Estimated Effort: 6-7 weeks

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

db/
└── schema.ts (additions)

store/
└── zero-schema.ts (additions)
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
