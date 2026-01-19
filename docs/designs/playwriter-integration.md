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

BrowserPlugin is **opt-in** - not included in default plugins due to external dependencies.

```yaml
# ~/.config/remy/worker.yaml
plugins:
  - package: '@remy/tools/browser'
    enabled: true
    config:
      host: localhost
      port: 19988
      defaultTimeout: 30000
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
app/
  components/
    browser/
      BrowserActionCard.tsx       # Displays browser tool results in conversation
      BrowserSessionPanel.tsx     # Session status and tab management
      BrowserInterventionCard.tsx # Human intervention requests
      workflow/
        WorkflowBuilder.tsx       # Visual workflow editor
        ExecutionViewer.tsx       # Real-time execution display
        StepCard.tsx              # Individual workflow step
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

### 7.1 Tables

```sql
-- Browser sessions (ephemeral, synced from workers)
CREATE TABLE browser_sessions (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connecting', -- connecting, connected, disconnected
  connected_at TEXT,
  disconnected_at TEXT,
  config JSONB,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Enabled tabs within sessions
CREATE TABLE browser_tabs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES browser_sessions(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT,
  enabled_at TEXT NOT NULL,
  disabled_at TEXT,
  status TEXT NOT NULL DEFAULT 'enabled' -- enabled, disabled, crashed
);

-- Saved workflows
CREATE TABLE browser_workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  steps JSONB NOT NULL,
  variables JSONB, -- default variable values
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT -- user ID
);

-- Workflow executions
CREATE TABLE browser_executions (
  id TEXT PRIMARY KEY,
  workflow_id TEXT REFERENCES browser_workflows(id) ON DELETE SET NULL,
  session_id TEXT REFERENCES browser_sessions(id),
  status TEXT NOT NULL DEFAULT 'pending', -- pending, running, paused, completed, failed, cancelled
  progress_current INTEGER DEFAULT 0,
  progress_total INTEGER,
  variables JSONB,
  result JSONB,
  error TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Execution step logs
CREATE TABLE browser_execution_steps (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES browser_executions(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  step_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, running, completed, failed, skipped
  input JSONB,
  output JSONB,
  error TEXT,
  duration_ms INTEGER,
  started_at TEXT,
  completed_at TEXT
);

-- Screenshots captured during execution
CREATE TABLE browser_screenshots (
  id TEXT PRIMARY KEY,
  execution_id TEXT REFERENCES browser_executions(id) ON DELETE CASCADE,
  step_index INTEGER,
  tab_id TEXT,
  url TEXT,
  data TEXT NOT NULL, -- base64 or file path
  with_labels BOOLEAN DEFAULT FALSE,
  captured_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Human intervention requests
CREATE TABLE browser_interventions (
  id TEXT PRIMARY KEY,
  execution_id TEXT NOT NULL REFERENCES browser_executions(id) ON DELETE CASCADE,
  step_index INTEGER,
  type TEXT NOT NULL, -- login_required, captcha, confirmation, error
  status TEXT NOT NULL DEFAULT 'pending', -- pending, resolved, cancelled, expired
  message TEXT,
  screenshot_id TEXT REFERENCES browser_screenshots(id),
  response JSONB,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  expires_at TEXT
);

-- Indices
CREATE INDEX idx_browser_tabs_session ON browser_tabs(session_id);
CREATE INDEX idx_browser_executions_workflow ON browser_executions(workflow_id);
CREATE INDEX idx_browser_executions_status ON browser_executions(status);
CREATE INDEX idx_browser_execution_steps_execution ON browser_execution_steps(execution_id);
CREATE INDEX idx_browser_screenshots_execution ON browser_screenshots(execution_id);
CREATE INDEX idx_browser_interventions_execution ON browser_interventions(execution_id);
CREATE INDEX idx_browser_interventions_status ON browser_interventions(status);
```

### 7.2 Entity Relationships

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

| Task | Effort | Priority |
|------|--------|----------|
| Create `packages/tools/src/browser/` structure | 0.5d | P0 |
| Implement `BrowserConfigSchema` | 0.5d | P0 |
| Implement `BrowserPlugin` class with lazy connection | 2d | P0 |
| Add basic tools: navigate, click, type, screenshot | 2d | P0 |
| WebSocket message protocol | 1d | P0 |
| Error types and handling | 1d | P0 |
| Export from `@remy/tools` | 0.5d | P0 |
| Unit tests with mock WebSocket | 1d | P1 |

**Deliverable:** Working BrowserPlugin that can be loaded by worker.

### Phase 2: Worker Integration (Week 2-3)

| Task | Effort | Priority |
|------|--------|----------|
| Add `browser` capability to worker registration | 0.5d | P0 |
| Implement session state management | 1d | P0 |
| Add remaining tools: extract, select, wait, evaluate | 1.5d | P0 |
| Operation queue for concurrent calls | 1d | P1 |
| Tab-level locking protocol | 1d | P1 |
| Integration tests with real relay | 2d | P1 |
| Worker configuration documentation | 0.5d | P1 |

**Deliverable:** BrowserPlugin works in production worker with multi-worker safety.

### Phase 3: Database & API (Week 3-4)

| Task | Effort | Priority |
|------|--------|----------|
| Database migrations for 6 tables | 1d | P0 |
| Zero schema updates | 0.5d | P0 |
| Sessions REST endpoints | 1d | P0 |
| Workflows CRUD endpoints | 1.5d | P0 |
| Executions endpoints | 1d | P0 |
| Interventions endpoints | 1d | P0 |
| SSE implementation | 1d | P1 |
| API tests | 1d | P1 |

**Deliverable:** Full REST API for browser automation management.

### Phase 4: UI Components (Week 4-5)

| Task | Effort | Priority |
|------|--------|----------|
| BrowserActionCard component | 1d | P0 |
| BrowserSessionPanel component | 1d | P0 |
| BrowserInterventionCard component | 1d | P0 |
| WorkflowBuilder (basic) | 2d | P1 |
| ExecutionViewer | 1.5d | P1 |
| SSE hooks for real-time updates | 1d | P1 |
| Component tests | 1d | P2 |

**Deliverable:** UI for viewing and managing browser automation.

### Phase 5: Workflow Engine (Week 5-6)

| Task | Effort | Priority |
|------|--------|----------|
| Workflow step types and validation | 1d | P0 |
| Execution engine | 2d | P0 |
| Variable interpolation | 1d | P0 |
| Loop and conditional steps | 1.5d | P1 |
| Intervention pause/resume | 1d | P1 |
| Workflow templates | 1d | P2 |

**Deliverable:** Complete workflow execution system.

### Phase 6: Polish & Advanced Features (Week 6-7)

| Task | Effort | Priority |
|------|--------|----------|
| Accessibility labels (Vimium-style) | 1d | P1 |
| Screenshot comparison/diff | 1d | P2 |
| Network interception hooks | 1d | P2 |
| Performance monitoring | 1d | P2 |
| Documentation | 1d | P1 |
| End-to-end tests | 2d | P1 |

**Deliverable:** Production-ready browser integration.

### Total Estimated Effort: 6-7 weeks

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

- [Playwriter MCP Documentation](https://github.com/anthropics/playwriter)
- [Playwright Browser Automation](https://playwright.dev/)
- [WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
- [Remy Worker Plugin System](../worker-implementation-plan.md)
- [Remy Browser Plugin Worker Integration](../browser-plugin-worker-integration.md)
