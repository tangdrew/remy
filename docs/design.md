# Remy: Design & Implementation Plan

## Overview

Remy implements the PACS v0.2 spec as a Bun TypeScript monorepo with three core components:

- **Hub**: Central agent coordinator (OpenCode SDK + PGlite + Durable Streams)
- **Worker**: Tool executor with plugin system
- **Client**: Terminal UI (OpenTUI)

All components communicate via Durable Streams for reliable, resumable messaging.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                           Hub Server                            │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐  │
│  │   OpenCode   │  │   PGlite     │  │   Durable Streams     │  │
│  │   SDK Agent  │  │   (threads,  │  │   Server              │  │
│  │              │  │   schedules) │  │                       │  │
│  └──────────────┘  └──────────────┘  └───────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
         ▲                                      ▲
         │ Pull-based                           │ Pull-based
         │ (Worker connects to Hub)             │ (Client connects to Hub)
         ▼                                      ▼
┌─────────────────────┐              ┌─────────────────────────────┐
│      Worker         │              │         Client (TUI)        │
│  ┌───────────────┐  │              │  ┌───────────────────────┐  │
│  │ Plugin System │  │              │  │       OpenTUI         │  │
│  │ (Tools)       │  │              │  │  - Thread list        │  │
│  └───────────────┘  │              │  │  - Chat view          │  │
│                     │              │  │  - Approvals          │  │
│  Tools loaded from: │              │  │  - Worker status      │  │
│  - npm packages     │              │  │  - Schedule mgmt      │  │
│  - Local plugins    │              │  └───────────────────────┘  │
└─────────────────────┘              └─────────────────────────────┘
```

---

## Package Structure

```
remy/
├── packages/
│   ├── core/                 # Shared types, schemas, protocol
│   │   ├── src/
│   │   │   ├── types/        # TypeScript types for all entities
│   │   │   ├── schemas/      # Zod schemas for validation
│   │   │   ├── protocol/     # Message types for streams
│   │   │   └── utils/        # Shared utilities
│   │   └── package.json      # @remy/core
│   │
│   ├── hub/                  # Hub server
│   │   ├── src/
│   │   │   ├── server.ts     # HTTP + Durable Streams server
│   │   │   ├── agent/        # OpenCode SDK integration
│   │   │   ├── db/           # PGlite schemas + queries
│   │   │   ├── scheduler/    # Cron-based scheduling
│   │   │   ├── router/       # Tool call routing
│   │   │   └── approval/     # Approval flow management
│   │   └── package.json      # @remy/hub
│   │
│   ├── worker/               # Worker runtime
│   │   ├── src/
│   │   │   ├── runtime.ts    # Main worker process
│   │   │   ├── plugins/      # Plugin loader system
│   │   │   ├── config/       # Worker configuration
│   │   │   └── stream/       # Hub connection management
│   │   └── package.json      # @remy/worker
│   │
│   ├── client/               # TUI client
│   │   ├── src/
│   │   │   ├── app.tsx       # OpenTUI app entry
│   │   │   ├── components/   # UI components
│   │   │   ├── screens/      # Thread, Chat, Approvals, etc.
│   │   │   └── store/        # State management
│   │   └── package.json      # @remy/client
│   │
│   └── tools/                # Example tool packages
│       ├── fs/               # Filesystem tools
│       │   └── package.json  # @remy/tool-fs
│       └── shell/            # Shell execution tools
│           └── package.json  # @remy/tool-shell
│
├── package.json              # Workspace root
├── tsconfig.json             # Shared TypeScript config
└── bunfig.toml               # Bun workspace config
```

---

## Technology Stack

| Component | Technology |
|-----------|------------|
| Runtime | Bun |
| Language | TypeScript |
| Agent Harness | OpenCode SDK |
| Database | PGlite |
| Messaging | Durable Streams |
| TUI Framework | OpenTUI (React reconciler) |
| Validation | Zod |

---

## Authentication Design

### Tier 1: Local Development (Same Machine)

- Unix domain sockets for hub ↔ worker/client on same machine
- No auth needed for localhost connections (detected automatically)
- Environment variable `REMY_HUB_URL` defaults to local socket

### Tier 2: Network Connections (VPS Workers)

- Pre-shared keys (PSK) generated per worker/client
- Hub generates `workerId` + `workerSecret` pair on registration
- Worker includes `Authorization: Bearer <workerSecret>` on all requests
- Secrets stored in hub's PGlite, worker stores in local config file

```typescript
// Worker config file (~/.config/remy/worker.yaml or env vars)
hubUrl: "http://localhost:4567"  // or "https://hub.example.com"
workerId: "wk_macbook"
workerSecret: "remy_sk_..."

// Hub validates on connect
const isLocal = req.socket.localAddress === req.socket.remoteAddress
const isValid = isLocal || validateBearerToken(req.headers.authorization)
```

---

## Durable Streams Design

### Stream Topology

| Stream | Direction | Purpose |
|--------|-----------|---------|
| `/worker/{workerId}/commands` | Hub → Worker | Tool calls, cancellations |
| `/worker/{workerId}/events` | Worker → Hub | Results, heartbeats, tool registration |
| `/client/{clientId}/events` | Hub → Client | Thread events, approvals |
| `/client/{clientId}/commands` | Client → Hub | Messages, approval responses |

### Message Protocol

```typescript
// Hub → Worker
type WorkerCommand = 
  | { type: "tool.call"; callId: string; tool: string; arguments: unknown }
  | { type: "tool.cancel"; callId: string }

// Worker → Hub
type WorkerEvent =
  | { type: "register"; workerId: string; tools: ToolDefinition[]; capabilities: string[] }
  | { type: "heartbeat"; timestamp: string }
  | { type: "tool.result"; callId: string; result?: unknown; error?: ToolError }

// Hub → Client
type ClientEvent =
  | { type: "message"; message: Message }
  | { type: "tool.calling"; callId: string; tool: string }
  | { type: "tool.result"; callId: string; result?: unknown; error?: ToolError }
  | { type: "approval.requested"; approval: Approval }
  | { type: "thread.completed"; threadId: string }
  | { type: "worker.status"; workers: WorkerStatus[] }

// Client → Hub
type ClientCommand =
  | { type: "message.send"; threadId?: string; content: string }
  | { type: "approval.resolve"; approvalId: string; decision: "approved" | "denied" }
  | { type: "thread.cancel"; threadId: string }
```

---

## Tool Plugin System

### Plugin Interface

```typescript
// @remy/core/src/types/tool.ts
export interface ToolPlugin {
  /** Unique namespace for this plugin's tools */
  namespace: string
  
  /** Tool definitions (MCP-compatible schema) */
  tools: ToolDefinition[]
  
  /** Initialize plugin (called once on load) */
  init?(config: unknown): Promise<void>
  
  /** Execute a tool call */
  execute(toolName: string, args: unknown): Promise<ToolResult>
  
  /** Cleanup on shutdown */
  destroy?(): Promise<void>
}

export interface ToolDefinition {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: {
    destructiveHint?: boolean
    readOnlyHint?: boolean
    idempotentHint?: boolean
    approvalTimeoutMs?: number  // Per-tool approval timeout
  }
}
```

### Plugin Discovery & Configuration

```yaml
# ~/.config/remy/worker.yaml
hubUrl: "http://localhost:4567"
workerId: "wk_macbook"
workerSecret: "remy_sk_..."

plugins:
  # npm package reference
  - package: "@remy/tool-fs"
    enabled: true
    config:
      rootPath: "/Users/andrew"
      allowWrite: true
  
  # Local file reference  
  - path: "./my-custom-tools"
    enabled: true
    config:
      someOption: "value"
  
  # Disable specific tools from a plugin
  - package: "@remy/tool-shell"
    enabled: true
    disabledTools:
      - "shell.exec"  # Too dangerous for now
```

### Example Tool Package

```typescript
// packages/tools/fs/src/index.ts
import type { ToolPlugin } from "@remy/core"

export default {
  namespace: "fs",
  
  tools: [
    {
      name: "fs.read",
      description: "Read contents of a file",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path to read" }
        },
        required: ["path"]
      },
      annotations: { readOnlyHint: true }
    },
    {
      name: "fs.write",
      description: "Write contents to a file",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" }
        },
        required: ["path", "content"]
      },
      annotations: { destructiveHint: true }
    }
  ],
  
  async init(config: { rootPath: string; allowWrite: boolean }) {
    this.rootPath = config.rootPath
    this.allowWrite = config.allowWrite
  },
  
  async execute(toolName: string, args: unknown) {
    switch (toolName) {
      case "fs.read":
        return { content: await Bun.file(args.path).text() }
      case "fs.write":
        if (!this.allowWrite) throw new Error("Write disabled")
        await Bun.write(args.path, args.content)
        return { success: true }
    }
  }
} satisfies ToolPlugin
```

---

## Database Schema (PGlite)

```sql
-- Threads
CREATE TABLE threads (
  id TEXT PRIMARY KEY,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active, completed, error, cancelled
  source_type TEXT NOT NULL, -- 'user' | 'schedule'
  source_id TEXT, -- scheduleId if from schedule
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Messages
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id),
  role TEXT NOT NULL, -- 'user' | 'assistant' | 'system'
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tool Calls
CREATE TABLE tool_calls (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id),
  tool TEXT NOT NULL,
  arguments JSONB NOT NULL,
  worker_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, running, completed, failed, cancelled
  result JSONB,
  error JSONB,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Approvals
CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES threads(id),
  call_id TEXT NOT NULL REFERENCES tool_calls(id),
  tool TEXT NOT NULL,
  arguments JSONB NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, denied, expired
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Workers
CREATE TABLE workers (
  id TEXT PRIMARY KEY,
  name TEXT,
  secret_hash TEXT NOT NULL,
  platform JSONB,
  capabilities TEXT[],
  tools JSONB,
  status TEXT NOT NULL DEFAULT 'offline', -- online, offline
  last_heartbeat TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Schedules
CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cron TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  prompt TEXT NOT NULL,
  thread_title_template TEXT,
  allowed_tools TEXT[],
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Clients (for auth)
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## Client TUI Components

### Main Layout

```tsx
// packages/client/src/app.tsx
import { render, Box, Text } from "@opentui/react"
import { ThreadList } from "./components/ThreadList"
import { ChatView } from "./components/ChatView"
import { WorkerStatus } from "./components/WorkerStatus"
import { ApprovalModal } from "./components/ApprovalModal"

function App() {
  return (
    <Box flexDirection="row" width="100%" height="100%">
      {/* Sidebar */}
      <Box width={30} borderStyle="single" flexDirection="column">
        <ThreadList />
        <WorkerStatus />
      </Box>
      
      {/* Main content */}
      <Box flexGrow={1} flexDirection="column">
        <ChatView />
      </Box>
      
      {/* Modal overlay for approvals */}
      <ApprovalModal />
    </Box>
  )
}

render(<App />)
```

### Component Structure

```
src/
├── app.tsx              # Main app with routing
├── components/
│   ├── ThreadList.tsx   # Sidebar thread list
│   ├── ChatView.tsx     # Message display + input
│   ├── ApprovalModal.tsx
│   ├── WorkerStatus.tsx
│   ├── ScheduleManager.tsx
│   └── common/          # Buttons, inputs, etc.
├── screens/
│   ├── HomeScreen.tsx   # Main split view
│   └── SettingsScreen.tsx
├── store/
│   ├── index.ts
│   ├── threads.ts       # Thread state
│   ├── workers.ts       # Worker status
│   └── connection.ts    # Stream connection
└── hooks/
    └── useStream.ts     # Durable stream hook
```

---

## Implementation Phases

### Phase 1: Foundation

| Task | Description |
|------|-------------|
| 1.1 | Initialize Bun monorepo with workspace config |
| 1.2 | Create `@remy/core` with TypeScript types for all PACS entities |
| 1.3 | Add Zod schemas for runtime validation |
| 1.4 | Define protocol message types (WorkerCommand, WorkerEvent, ClientCommand, ClientEvent) |
| 1.5 | Set up shared tsconfig, eslint, prettier |

### Phase 2: Hub Server

| Task | Description |
|------|-------------|
| 2.1 | Initialize PGlite with database schema |
| 2.2 | Integrate Durable Streams server |
| 2.3 | Implement worker registry (register, heartbeat, timeout detection) |
| 2.4 | Implement client registry with auth |
| 2.5 | Build stream endpoints |
| 2.6 | Add local socket detection for auth bypass on localhost |
| 2.7 | Implement PSK auth for remote connections |

### Phase 3: Worker Runtime

| Task | Description |
|------|-------------|
| 3.1 | Create worker configuration loader (YAML + env vars) |
| 3.2 | Build plugin discovery system (npm packages + local paths) |
| 3.3 | Implement plugin interface with init/execute/destroy lifecycle |
| 3.4 | Connect to hub via Durable Streams |
| 3.5 | Send registration with aggregated tools from plugins |
| 3.6 | Implement heartbeat loop |
| 3.7 | Handle tool.call dispatch to appropriate plugin |
| 3.8 | Handle tool.cancel (best-effort via AbortController) |
| 3.9 | Create `@remy/tool-fs` (read, write, list, search) |
| 3.10 | Create `@remy/tool-shell` (exec with configurable restrictions) |

### Phase 4: Agent Integration

| Task | Description |
|------|-------------|
| 4.1 | Integrate OpenCode SDK into hub |
| 4.2 | Build tool aggregation from online workers |
| 4.3 | Implement tool routing (find capable worker, dispatch call) |
| 4.4 | Build approval flow: check annotations → pause → emit → wait → resume/error |
| 4.5 | Make approval timeout configurable per-tool (default: 5 minutes) |
| 4.6 | Thread management: create, continue, complete, cancel |
| 4.7 | Store messages and tool calls in PGlite |
| 4.8 | Emit thread events to subscribed clients |

### Phase 5: Client TUI

| Task | Description |
|------|-------------|
| 5.1 | Set up OpenTUI with React reconciler |
| 5.2 | Build connection manager with Durable Streams client |
| 5.3 | Implement state store (threads, messages, workers, approvals) |
| 5.4 | Create ThreadList component |
| 5.5 | Create ChatView component (message display + streaming + input) |
| 5.6 | Create ApprovalModal component |
| 5.7 | Create WorkerStatus component |
| 5.8 | Create ScheduleManager component |
| 5.9 | Add keyboard navigation and shortcuts |

### Phase 6: Scheduling

| Task | Description |
|------|-------------|
| 6.1 | Implement cron parser and next-run calculator |
| 6.2 | Build scheduler loop (check schedules, trigger threads) |
| 6.3 | Template variable expansion (`{{date}}`, `{{datetime}}`, `{{time}}`) |
| 6.4 | Schedule CRUD in PGlite |
| 6.5 | Expose schedule management to clients |

### Phase 7: Dev Mode & Polish

| Task | Description |
|------|-------------|
| 7.1 | Create `remy dev` command that starts hub + worker + client in one process |
| 7.2 | Add graceful shutdown handling |
| 7.3 | Implement reconnection logic with exponential backoff |
| 7.4 | Add structured logging |
| 7.5 | Error handling and user-friendly error messages |
| 7.6 | README and basic documentation |

---

## Key Design Decisions

| Decision | Choice |
|----------|--------|
| Monorepo tool | Bun workspaces |
| Workspace name | `@remy/*` |
| Auth (local) | Auto-bypass for localhost/unix socket |
| Auth (remote) | Pre-shared key (Bearer token) |
| Worker connection | Pull-based (worker initiates to hub) |
| Streams | Bidirectional per connection |
| Approval timeout | Configurable per-tool, default 5 min |
| LLM providers | Anthropic + OpenAI via OpenCode SDK (model-agnostic) |
| Persistence | PGlite (hub only, workers stateless) |
| TUI framework | OpenTUI with React reconciler |
| Tool plugins | npm packages + local paths, config in YAML |

---

## File Deliverables

```
packages/core/
├── src/
│   ├── index.ts
│   ├── types/
│   │   ├── thread.ts
│   │   ├── message.ts
│   │   ├── tool.ts
│   │   ├── worker.ts
│   │   ├── approval.ts
│   │   └── schedule.ts
│   ├── schemas/          # Zod schemas matching types
│   ├── protocol/
│   │   ├── worker.ts     # WorkerCommand, WorkerEvent
│   │   └── client.ts     # ClientCommand, ClientEvent
│   └── utils/
│       └── id.ts         # ID generation (th_, msg_, tc_, etc.)
└── package.json

packages/hub/
├── src/
│   ├── index.ts          # Entry point
│   ├── server.ts         # HTTP + Durable Streams
│   ├── auth.ts           # Local detection + PSK validation
│   ├── db/
│   │   ├── schema.sql
│   │   ├── client.ts     # PGlite wrapper
│   │   └── queries/      # Thread, message, tool_call queries
│   ├── agent/
│   │   ├── runner.ts     # OpenCode SDK integration
│   │   └── tools.ts      # Tool aggregation + routing
│   ├── registry/
│   │   ├── workers.ts    # Worker lifecycle
│   │   └── clients.ts    # Client lifecycle
│   ├── approval/
│   │   └── manager.ts    # Approval flow
│   └── scheduler/
│       └── cron.ts       # Schedule execution
└── package.json

packages/worker/
├── src/
│   ├── index.ts          # Entry point
│   ├── runtime.ts        # Main worker loop
│   ├── config.ts         # YAML + env config loader
│   ├── plugins/
│   │   ├── loader.ts     # Plugin discovery + instantiation
│   │   └── registry.ts   # Tool → plugin mapping
│   └── stream/
│       └── connection.ts # Hub connection + reconnect
└── package.json

packages/client/
├── src/
│   ├── index.tsx         # Entry point
│   ├── app.tsx           # Main layout
│   ├── components/
│   │   ├── ThreadList.tsx
│   │   ├── ChatView.tsx
│   │   ├── ApprovalModal.tsx
│   │   ├── WorkerStatus.tsx
│   │   └── ScheduleManager.tsx
│   ├── store/
│   │   ├── index.ts
│   │   ├── threads.ts
│   │   ├── workers.ts
│   │   └── connection.ts
│   └── hooks/
│       └── useStream.ts
└── package.json

packages/tools/fs/
├── src/
│   └── index.ts          # ToolPlugin implementation
└── package.json          # @remy/tool-fs

packages/tools/shell/
├── src/
│   └── index.ts          # ToolPlugin implementation
└── package.json          # @remy/tool-shell
```

---

## Related Documentation

- [Web Client Design](./web-client-design.md) - TanStack Start web app with AI SDK 6 integration

## References

- [PACS v0.2 Specification](../spec.md)
- [Durable Streams](https://github.com/durable-streams/durable-streams)
- [OpenCode SDK](https://opencode.ai/docs/sdk/)
- [PGlite](https://pglite.dev/)
- [OpenTUI](https://github.com/sst/opentui)
- [AI SDK 6](https://ai-sdk.dev/docs)
- [TanStack Start](https://tanstack.com/start)
- [LiveStore](https://docs.livestore.dev)
