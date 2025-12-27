# Worker Implementation Plan

## Overview

This document outlines the plan for fleshing out the worker protocol and implementing a local worker with development tools for the Remy hub.

## Current State

### Architecture Summary

The system already has a **fully functional** worker implementation:

```
┌─────────────────────────────────────────────────────────────────┐
│                           Hub Server                             │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ AI Agent    │  │ MCP Server  │  │ Stream Manager          │  │
│  │ (AI SDK 6)  │──│ (routing)   │──│ (SSE pub/sub)           │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│         │               │                    │                   │
│         └───────────────┴────────────────────┴───────────────────│
│                         Tool Execution                           │
└─────────────────────────────────────────────────────────────────┘
          │                                    ▲
          │ SSE: tool.call                     │ POST: tool.result
          ▼                                    │
┌─────────────────────────────────────────────────────────────────┐
│                        Worker Runtime                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ Config      │  │ Plugin      │  │ Hub Connection          │  │
│  │ (YAML/env)  │  │ Registry    │  │ (SSE + HTTP)            │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│         │               │                                        │
│         └───────────────┴────────────────────────────────────────│
│                      Tool Plugins                                │
│   ┌────────────┐  ┌────────────┐  ┌────────────┐                │
│   │ fs:read    │  │ shell:exec │  │ ...more    │                │
│   │ fs:write   │  │ shell:spawn│  │ tools      │                │
│   │ fs:search  │  │ shell:kill │  │            │                │
│   └────────────┘  └────────────┘  └────────────┘                │
└─────────────────────────────────────────────────────────────────┘
```

### Existing Components

| Component | Location | Status |
|-----------|----------|--------|
| Worker Runtime | `packages/worker/src/runtime.ts` | Complete |
| Config Loader | `packages/worker/src/config.ts` | Complete |
| Plugin Registry | `packages/worker/src/plugins/registry.ts` | Complete |
| Hub Connection | `packages/worker/src/stream/connection.ts` | Complete |
| FS Plugin | `packages/tools/fs/src/index.ts` | Complete |
| Shell Plugin | `packages/tools/shell/src/index.ts` | Complete |
| Worker Protocol | `packages/core/src/protocol/worker.ts` | Complete |
| Hub Worker Handling | `packages/hub/src/server.ts` | Complete |
| MCP Executor | `packages/hub/src/mcp/executor.ts` | Complete |

### The Problem

The `dev` command starts a `WorkerRuntime` but **does not configure any plugins**:

```typescript
// packages/cli/src/commands/dev.ts:188
workerRuntime = new WorkerRuntime()
await workerRuntime.start()  // Starts with 0 tools!
```

This means when you run `bun dev`, the worker connects to the hub but registers **zero tools**.

---

## Implementation Plan

### Phase 1: Dev Command Enhancement

**Goal**: Make `bun dev` automatically start a local worker with useful development tools.

#### 1.1 Modify WorkerRuntime to Accept Configuration

File: `packages/worker/src/runtime.ts`

```typescript
export interface WorkerRuntimeOptions {
  /** Override config file/env configuration */
  config?: Partial<WorkerConfig>
  /** Pre-loaded plugins (skip dynamic loading) */
  plugins?: ToolPlugin[]
}

export class WorkerRuntime {
  constructor(private options?: WorkerRuntimeOptions) {}
  
  async start(): Promise<void> {
    // Merge provided config with loaded config
    this.config = {
      ...loadConfig(),
      ...this.options?.config,
    }
    
    // Use provided plugins or load from config
    if (this.options?.plugins) {
      for (const plugin of this.options.plugins) {
        this.registry.register(plugin)
      }
    } else {
      const plugins = await loadPlugins(this.config.plugins)
      // ...
    }
  }
}
```

#### 1.2 Create Dev Worker Factory

File: `packages/cli/src/commands/dev-worker.ts` (new)

```typescript
import { FsPlugin, ShellPlugin } from '@remy/tools'
import { WorkerRuntime } from '@remy/worker'
import os from 'node:os'

export interface DevWorkerOptions {
  workerId?: string
  hubUrl: string
  workerSecret?: string
  rootPath?: string
  allowWrite?: boolean
}

export async function createDevWorker(options: DevWorkerOptions): Promise<WorkerRuntime> {
  const rootPath = options.rootPath ?? process.cwd()
  
  // Initialize plugins with dev-friendly config
  const fsPlugin = new FsPlugin()
  await fsPlugin.init({
    rootPath,
    allowWrite: options.allowWrite ?? true,
  })
  
  const shellPlugin = new ShellPlugin()
  await shellPlugin.init({
    cwd: rootPath,
    defaultTimeout: 120_000, // 2 minutes for dev
  })
  
  return new WorkerRuntime({
    config: {
      workerId: options.workerId ?? `dev-${os.hostname()}-${process.pid}`,
      hubUrl: options.hubUrl,
      workerSecret: options.workerSecret ?? 'dev-secret',
      plugins: [], // We provide plugins directly
    },
    plugins: [fsPlugin, shellPlugin],
  })
}
```

#### 1.3 Update Dev Command

File: `packages/cli/src/commands/dev.ts`

```typescript
import { createDevWorker } from './dev-worker'

// In startDev():
console.log('🔧 Starting worker...')
workerRuntime = await createDevWorker({
  workerId: process.env.REMY_WORKER_ID ?? `local-${Date.now()}`,
  hubUrl: hubUrl,
  workerSecret: process.env.REMY_WORKER_SECRET ?? 'dev-secret-change-in-production',
  rootPath: process.cwd(),
  allowWrite: true,
})
await workerRuntime.start()
console.log(`✅ Worker started with ${workerRuntime.getStats().toolCount} tools`)
```

---

### Phase 2: Unified Tools Package

Currently tools are split across separate packages (`@remy/tool-fs`, `@remy/tool-shell`). We should consolidate them into a single `@remy/tools` package for easier imports.

#### 2.0 Create Unified `@remy/tools` Package

**Current Structure:**
```
packages/tools/
├── fs/
│   ├── src/index.ts
│   └── package.json      # @remy/tool-fs
└── shell/
    ├── src/index.ts
    └── package.json      # @remy/tool-shell
```

**New Structure:**
```
packages/tools/
├── src/
│   ├── index.ts          # Re-exports all plugins
│   ├── fs/
│   │   ├── index.ts      # FsPlugin
│   │   ├── edit.ts       # Edit tool logic
│   │   └── ...
│   ├── shell/
│   │   └── index.ts      # ShellPlugin
│   └── webfetch/
│       └── index.ts      # WebFetchPlugin
└── package.json          # @remy/tools
```

**Unified Export:**

File: `packages/tools/src/index.ts`

```typescript
// Plugin classes
export { FsPlugin } from './fs'
export { ShellPlugin } from './shell'
export { WebFetchPlugin } from './webfetch'

// Convenience: create all default plugins
export function createDefaultPlugins(config: {
  rootPath: string
  allowWrite?: boolean
  cwd?: string
}) {
  return {
    fs: new FsPlugin({ rootPath: config.rootPath, allowWrite: config.allowWrite }),
    shell: new ShellPlugin({ cwd: config.cwd ?? config.rootPath }),
  }
}
```

**Usage:**

```typescript
// Before (multiple imports)
import { FsPlugin } from '@remy/tool-fs'
import { ShellPlugin } from '@remy/tool-shell'

// After (single import)
import { FsPlugin, ShellPlugin, createDefaultPlugins } from '@remy/tools'

// Or even simpler for dev:
const plugins = createDefaultPlugins({ rootPath: process.cwd(), allowWrite: true })
```

**Package.json:**

```json
{
  "name": "@remy/tools",
  "version": "0.1.0",
  "type": "module",
  "main": "src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./fs": "./src/fs/index.ts",
    "./shell": "./src/shell/index.ts",
    "./webfetch": "./src/webfetch/index.ts"
  },
  "dependencies": {
    "@remy/core": "workspace:*"
  }
}
```

This allows both unified imports (`@remy/tools`) and specific imports (`@remy/tools/fs`) if needed.

---

### Phase 3: Enhanced Tools (Inspired by OpenCode)

OpenCode has a well-designed set of tools. We should enhance our existing tools and add new ones.

#### 3.1 Enhanced File Tools

Current fs plugin has: `read`, `write`, `list`, `search`

**Enhancements based on OpenCode:**

| Tool | OpenCode Feature | Implementation |
|------|------------------|----------------|
| `fs:read` | Line numbers with padding | Add `00001\|` prefix format |
| `fs:read` | Binary file detection | Check for null bytes, non-printable chars |
| `fs:read` | Image/PDF support | Return base64 with mime type |
| `fs:read` | .env blocking | Block `.env`, `.env.local`, etc. |
| `fs:write` | LSP diagnostics | Run typecheck after write |
| `fs:edit` | **NEW** - surgical edits | oldString/newString replacement |
| `fs:glob` | **NEW** - pattern matching | Glob patterns sorted by mtime |
| `fs:grep` | **NEW** - content search | Ripgrep with line numbers |

**New Tool: `fs:edit`**

```typescript
{
  name: 'edit',
  description: 'Performs exact string replacements in files',
  inputSchema: {
    type: 'object',
    properties: {
      filePath: { type: 'string', description: 'Absolute path to file' },
      oldString: { type: 'string', description: 'Text to replace' },
      newString: { type: 'string', description: 'Replacement text' },
      replaceAll: { type: 'boolean', description: 'Replace all occurrences' },
    },
    required: ['filePath', 'oldString', 'newString'],
  },
  annotations: {
    destructiveHint: true,
  },
}
```

OpenCode's edit tool has sophisticated fuzzy matching:
- Line-trimmed matching
- Block anchor matching (first/last line anchors)
- Whitespace normalization
- Indentation flexibility
- Escape sequence handling

**New Tool: `fs:glob`**

```typescript
{
  name: 'glob',
  description: 'Find files matching glob patterns',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Glob pattern (e.g., "**/*.ts")' },
      path: { type: 'string', description: 'Directory to search in' },
    },
    required: ['pattern'],
  },
  annotations: {
    readOnlyHint: true,
  },
}
```

**New Tool: `fs:grep`**

```typescript
{
  name: 'grep',
  description: 'Search file contents using regex',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Regex pattern' },
      path: { type: 'string', description: 'Directory to search' },
      include: { type: 'string', description: 'File pattern filter' },
    },
    required: ['pattern'],
  },
  annotations: {
    readOnlyHint: true,
  },
}
```

#### 3.2 Enhanced Shell Tools

Current shell plugin has: `exec`, `spawn`, `kill`

**Enhancements based on OpenCode:**

| Feature | Description |
|---------|-------------|
| Command parsing | Use tree-sitter to parse and validate commands |
| Path checking | Validate paths don't escape allowed directories |
| Output streaming | Stream output during execution via metadata |
| Timeout handling | Configurable per-command timeout |
| Description field | Require short description of command purpose |

#### 3.3 New WebFetch Plugin

For web research capabilities (added to `@remy/tools/webfetch`):

```typescript
{
  name: 'fetch',
  description: 'Fetch URL content and convert to markdown',
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'URL to fetch' },
      format: { 
        type: 'string', 
        enum: ['text', 'markdown', 'html'],
        description: 'Output format' 
      },
      timeout: { type: 'number', description: 'Timeout in seconds' },
    },
    required: ['url', 'format'],
  },
  annotations: {
    readOnlyHint: true,
  },
}
```

---

### Phase 4: Protocol Enhancements

#### 4.1 Add Platform Info to Worker Registration

File: `packages/core/src/protocol/worker.ts`

```typescript
export interface WorkerRegisterEvent {
  type: 'register'
  workerId: string
  tools: ToolDefinition[]
  capabilities: string[]
  secretHash?: string
  platform?: {
    os?: string      // 'darwin', 'linux', 'win32'
    arch?: string    // 'x64', 'arm64'
    version?: string // Node/Bun version
    hostname?: string // Machine hostname
  }
}
```

#### 4.2 Populate Platform Info in Worker Runtime

File: `packages/worker/src/runtime.ts`

```typescript
private async sendRegistration(): Promise<void> {
  const event: WorkerEvent = {
    type: 'register',
    workerId: this.config.workerId,
    tools: this.registry.getAllTools(),
    capabilities: this.getCapabilities(),
    platform: {
      os: process.platform,
      arch: process.arch,
      version: process.version,
      hostname: os.hostname(),
    },
  }
  await this.connection.send(event)
}

private getCapabilities(): string[] {
  const caps: string[] = []
  
  // Add platform capabilities
  if (process.platform === 'darwin') caps.push('macos')
  if (process.platform === 'linux') caps.push('linux')
  if (process.platform === 'win32') caps.push('windows')
  
  // Add tool-based capabilities
  if (this.registry.getPlugin('fs')) caps.push('filesystem')
  if (this.registry.getPlugin('shell')) caps.push('shell')
  
  return caps
}
```

#### 4.3 Add Worker Name Support

Allow workers to have human-readable names:

```typescript
interface WorkerConfig {
  // ... existing fields
  name?: string  // Human-readable name like "Andrew's MacBook"
}
```

---

### Phase 5: Testing

#### 5.1 Manual Testing

1. Run `bun dev`
2. Verify worker shows tools in topology view
3. Send a message that triggers tool use
4. Verify tool execution works end-to-end

#### 5.2 Integration Tests

File: `packages/worker/src/runtime.test.ts`

```typescript
describe('WorkerRuntime', () => {
  it('registers tools with hub on start', async () => {
    // Mock hub server
    // Start worker with test plugins
    // Verify registration event received
  })
  
  it('executes tool calls from hub', async () => {
    // Start worker with fs plugin
    // Send tool.call command
    // Verify tool.result response
  })
  
  it('sends heartbeats', async () => {
    // Start worker
    // Wait for heartbeat interval
    // Verify heartbeat received
  })
})
```

---

## File Changes Summary

| File | Change |
|------|--------|
| `packages/tools/package.json` | **NEW** - Unified `@remy/tools` package |
| `packages/tools/src/index.ts` | **NEW** - Re-exports all plugins |
| `packages/tools/src/fs/index.ts` | Move from `packages/tools/fs/src/index.ts` |
| `packages/tools/src/fs/edit.ts` | **NEW** - Edit tool implementation |
| `packages/tools/src/shell/index.ts` | Move from `packages/tools/shell/src/index.ts` |
| `packages/tools/src/webfetch/index.ts` | **NEW** - WebFetch plugin |
| `packages/tools/fs/` | **DELETE** - Old separate package |
| `packages/tools/shell/` | **DELETE** - Old separate package |
| `packages/worker/src/runtime.ts` | Add options parameter, platform info |
| `packages/cli/src/commands/dev.ts` | Use createDevWorker |
| `packages/cli/src/commands/dev-worker.ts` | **NEW** - Dev worker factory |
| `packages/core/src/protocol/worker.ts` | Add hostname to platform |

---

## Implementation Order

1. **Unified Package** (30 min): Create `@remy/tools` with re-exports
2. **Quick Win** (30 min): Modify dev.ts to configure existing plugins
3. **Platform Info** (15 min): Add platform/capabilities to registration
4. **Edit Tool** (2 hrs): Port OpenCode's edit logic
5. **Glob/Grep** (1 hr): Add file search tools
6. **WebFetch** (1 hr): Add URL fetching tool
7. **Testing** (1 hr): Add integration tests

---

## OpenCode Tool Reference

Tools from OpenCode that are worth studying:

| Tool | Source | Key Features |
|------|--------|--------------|
| `read` | `read.ts` | Line numbers, binary detection, .env blocking |
| `edit` | `edit.ts` | Multiple fuzzy matching strategies, LSP diagnostics |
| `write` | `write.ts` | LSP diagnostics, file existence check |
| `glob` | `glob.ts` | Ripgrep integration, mtime sorting |
| `grep` | `grep.ts` | Ripgrep, line context, file grouping |
| `bash` | `bash.ts` | Tree-sitter parsing, path validation, output streaming |
| `webfetch` | `webfetch.ts` | HTML to markdown, timeout handling |
| `task` | `task.ts` | Sub-agent spawning |
| `batch` | `batch.ts` | Parallel tool execution |

Key patterns from OpenCode:
- `.txt` files for tool descriptions (keeps code clean)
- Zod schemas for type-safe parameter validation
- Rich metadata in tool results
- LSP integration for diagnostics
- Ripgrep for fast file operations

---

## Success Criteria

- [ ] `bun dev` starts worker with 6+ tools
- [ ] Tools show up in hub topology
- [ ] File operations work (read, write, edit)
- [ ] Shell commands execute properly
- [ ] Worker shows platform info in UI
- [ ] Heartbeats keep worker online
