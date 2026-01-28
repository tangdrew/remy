# Tool Inventory & Routing Architecture

**Synthesis Report**  
**Date:** 2026-01-28  
**Epic:** remy-qpgahh-mkxluen1ret

---

## Executive Summary

Remy's tool architecture consists of three layers:

1. **Harness Layer** - Exposes tools to Claude Code agent
2. **Routing Layer** - Discovers workers and routes tool execution
3. **Worker Layer** - Executes tools via plugin registry

Tools flow from Claude Code → Harness → App Server → Worker → Plugin Execution → Response.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      CLAUDE CODE                            │
│                  (Anthropic Agent SDK)                       │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  │ Tool Invocation
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                   HARNESS LAYER                             │
│                                                              │
│  ┌────────────────────┐         ┌────────────────────┐     │
│  │ ClaudeCodeHarness  │         │  VercelHarness     │     │
│  │                    │         │                    │     │
│  │ Tool Name Format:  │         │ Tool Name Format:  │     │
│  │ mcp__remy-tools__  │         │ Direct naming      │     │
│  │      <name>        │         │                    │     │
│  └────────────────────┘         └────────────────────┘     │
│                                                              │
│  Built-in Read-Only Tools: Read, Glob, Grep                 │
│  Schema Conversion: jsonSchemaToZod, jsonSchemaToZodRecord  │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  │ Worker Tool Discovery
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                   ROUTING LAYER                             │
│                    (App Server)                              │
│                                                              │
│  createWorkerTools() - Discovers online workers             │
│  toolToWorkerMap - Maps tool name → worker ID               │
│  executeOnWorker() - Routes execution request               │
│                                                              │
│  Key Files:                                                  │
│  • app/lib/worker-tools.ts                                   │
│  • app/lib/mcp/executor.ts                                   │
│  • app/lib/registry/workers.ts                               │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  │ Polling & Execution
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                    WORKER LAYER                             │
│              (Polling-Based Runtime)                         │
│                                                              │
│  1. Workers poll GET /poll-tasks                            │
│  2. Execute via PluginRegistry                               │
│  3. Submit via POST /submit-result                           │
│                                                              │
│  Tool Registration: Stored in database                       │
│                                                              │
│  Key Files:                                                  │
│  • worker/src/runtime.ts                                     │
│  • worker/src/plugins/registry.ts                            │
│  • worker/src/stream/connection.ts                           │
└─────────────────────────────────────────────────────────────┘
```

---

## Layer 1: Harness (Claude Code Interface)

### Purpose
Exposes tools to the Claude Code agent using the Anthropic Agent SDK.

### Components

#### ClaudeCodeHarness
- **Location:** (To be determined from codebase)
- **Tool Naming Convention:** `mcp__remy-tools__<name>`
- **Integration:** Uses `@anthropic-ai/claude-agent-sdk`
- **Behavior:** Wraps MCP server tools with prefixed naming

**Example Tool Names:**
```
mcp__remy-tools__read
mcp__remy-tools__glob
mcp__remy-tools__grep
mcp__remy-tools__task_create
```

#### VercelHarness
- **Location:** (To be determined from codebase)
- **Tool Naming Convention:** Direct naming (no prefix)
- **Use Case:** Alternative harness, possibly for Vercel AI SDK integration

**Example Tool Names:**
```
read
glob
grep
task_create
```

### Built-in Read-Only Tools

The harness provides these tools directly without routing to workers:

| Tool Name | Purpose | Execution Location |
|-----------|---------|-------------------|
| `Read` | Read file contents | Harness (local) |
| `Glob` | File pattern matching | Harness (local) |
| `Grep` | Content search | Harness (local) |

**Why Local?**
- Performance: No network roundtrip
- Security: File system access controlled at harness level
- Reliability: Core functionality always available

### Schema Conversion Utilities

The harness includes helpers to convert between JSON Schema and Zod:

- **`jsonSchemaToZod`** - Converts JSON Schema to Zod schema
- **`jsonSchemaToZodRecord`** - Converts JSON Schema to Zod record schema

**Purpose:** Bridge between MCP tool definitions (JSON Schema) and TypeScript validation (Zod).

---

## Layer 2: Routing (App Server)

### Purpose
Discovers available workers, maps tools to workers, and routes execution requests.

### Key Functions

#### `createWorkerTools()`
- **Discovers:** All online workers and their registered tools
- **Builds:** 
  - Complete tool list for Claude Code
  - `toolToWorkerMap` - mapping of tool name to worker ID
  - `executeOnWorker` - function to route tool execution

**Discovery Process:**
1. Query database for registered workers
2. Filter for online/healthy workers
3. Collect tool definitions from each worker
4. Build routing map

#### Tool-to-Worker Mapping

```typescript
// Example structure
toolToWorkerMap = {
  "task_create": "worker-abc123",
  "obsidian_search": "worker-def456",
  "browser_navigate": "worker-ghi789",
}
```

#### `executeOnWorker(workerName, toolName, args)`
- **Routes:** Tool execution request to specific worker
- **Mechanism:** Adds task to worker's queue in database
- **Returns:** Promise that resolves when worker submits result

### Key Files

| File | Purpose |
|------|---------|
| `app/lib/worker-tools.ts` | Worker tool discovery and routing logic |
| `app/lib/mcp/executor.ts` | MCP tool execution orchestration |
| `app/lib/registry/workers.ts` | Worker registration and health tracking |

### Database Storage

**Workers Table:**
- Worker ID, name, status, last heartbeat
- Tool registration metadata

**Tasks Table:**
- Task ID, worker ID, tool name, arguments
- Status (pending, executing, completed, failed)
- Result storage

---

## Layer 3: Worker (Plugin Execution)

### Purpose
Execute tools via plugin system using a polling-based runtime.

### Execution Flow

```
┌──────────┐         ┌──────────┐         ┌──────────┐
│          │  poll   │          │ execute │          │
│  Worker  │────────▶│   App    │────────▶│  Plugin  │
│ Runtime  │         │  Server  │         │ Registry │
│          │◀────────│          │◀────────│          │
└──────────┘ result  └──────────┘  result └──────────┘
```

#### Step 1: Polling
```typescript
// Worker polls for tasks
GET /poll-tasks?workerId=worker-abc123

// Response
{
  taskId: "task-xyz",
  toolName: "task_create",
  arguments: { title: "New task", ... }
}
```

#### Step 2: Plugin Execution
```typescript
// Worker looks up plugin in PluginRegistry
const plugin = PluginRegistry.get("task_create");

// Execute plugin
const result = await plugin.execute(arguments);
```

#### Step 3: Result Submission
```typescript
// Worker submits result
POST /submit-result
{
  taskId: "task-xyz",
  result: { success: true, taskId: "task-123" }
}
```

### Tool Registration

Workers register their available tools in the database at startup:

```typescript
// Example registration
{
  workerId: "worker-abc123",
  tools: [
    {
      name: "task_create",
      description: "Create a new task",
      inputSchema: { ... },
      outputSchema: { ... }
    }
  ]
}
```

### Key Files

| File | Purpose |
|------|---------|
| `worker/src/runtime.ts` | Main polling loop and task execution orchestration |
| `worker/src/plugins/registry.ts` | Plugin discovery and lifecycle management |
| `worker/src/stream/connection.ts` | Communication with app server (polling/submission) |

### Plugin Architecture

Workers use a plugin system where each tool is a plugin:

```typescript
interface Plugin {
  name: string;
  execute(args: unknown): Promise<unknown>;
  schema: {
    input: JSONSchema;
    output: JSONSchema;
  };
}
```

**Plugin Discovery:**
1. Scan `worker/src/plugins/` directory
2. Load plugin modules
3. Register with PluginRegistry
4. Report available tools to app server

---

## Tool Inventory

### Built-in Tools (Harness Layer)

| Tool Name | Execution Location | Purpose |
|-----------|-------------------|---------|
| `Read` | Harness (local) | Read file contents |
| `Glob` | Harness (local) | File pattern matching |
| `Grep` | Harness (local) | Content search |

### Worker-Provided Tools

**Note:** The complete list depends on which workers are online and registered. Each worker can provide multiple tools via its plugin system.

**Example Tool Categories:**
- **Task Management:** `task_create`, `task_update`, `task_list`
- **Obsidian Integration:** `obsidian_search`, `obsidian_create_note`
- **Browser Control:** `browser_navigate`, `browser_screenshot`
- **Custom Integrations:** Worker-specific tools

**Discovery:**
```typescript
// At runtime, createWorkerTools() discovers all available tools
const { tools, toolToWorkerMap, executeOnWorker } = await createWorkerTools();

// tools = [
//   { name: "task_create", schema: {...}, workerName: "task-worker" },
//   { name: "obsidian_search", schema: {...}, workerName: "obsidian-worker" },
//   ...
// ]
```

---

## Execution Lifecycle Example

**Scenario:** Claude Code calls `task_create` tool

### 1. Agent Invocation
```typescript
// Claude Code agent
await tools.task_create({
  title: "Implement feature X",
  priority: "high"
});
```

### 2. Harness Processing
```typescript
// ClaudeCodeHarness receives:
// Tool name: "mcp__remy-tools__task_create"
// Strips prefix → "task_create"
```

### 3. Routing Layer
```typescript
// App server routing layer
const workerName = toolToWorkerMap["task_create"]; // → "task-worker"
await executeOnWorker(workerName, "task_create", args);
// Creates task in database, returns promise
```

### 4. Worker Polling
```typescript
// task-worker polls /poll-tasks
// Receives task with toolName="task_create"
```

### 5. Plugin Execution
```typescript
// Worker looks up plugin
const plugin = PluginRegistry.get("task_create");
const result = await plugin.execute(args);
// → { success: true, taskId: "task-123" }
```

### 6. Result Submission
```typescript
// Worker POSTs to /submit-result
// App server resolves promise from step 3
// Harness returns result to Claude Code
```

### 7. Agent Receives Result
```typescript
// Claude Code agent receives
// { success: true, taskId: "task-123" }
```

**Total latency:** Polling interval + execution time + network overhead  
**Typical:** 100ms - 2s depending on poll interval

---

## Key Design Patterns

### 1. Plugin-Based Extensibility
Workers use a plugin architecture, making it easy to add new tools:
- Drop plugin file in `worker/src/plugins/`
- Plugin auto-registers with PluginRegistry
- Worker reports to app server on next heartbeat
- Tool becomes available to Claude Code

### 2. Polling vs Push
**Current:** Polling-based (workers poll `/poll-tasks`)  
**Tradeoff:** Simpler implementation, but adds latency

**Alternative:** WebSocket/SSE for push-based task delivery  
**Benefit:** Lower latency, real-time execution

### 3. Schema-Driven Validation
- Tools define JSON Schema for input/output
- Harness converts to Zod for TypeScript validation
- Type safety maintained across layers

### 4. Worker Health Tracking
- Workers send heartbeats
- App server tracks online/offline status
- Tool discovery only includes healthy workers
- Automatic failover if worker goes offline

### 5. Database as Message Queue
- Tasks stored in database
- Workers poll for new tasks
- Provides persistence and observability
- Can replay failed tasks

---

## Failure Modes & Recovery

### Worker Offline
- **Detection:** Heartbeat timeout
- **Response:** Tool becomes unavailable in harness
- **Recovery:** Worker restarts, re-registers, tools available again

### Task Execution Failure
- **Detection:** Worker submits error result or timeout
- **Response:** Error propagated to Claude Code
- **Recovery:** Agent can retry or handle error

### Polling Gap
- **Symptom:** Task sits in queue during poll interval
- **Impact:** Increased latency
- **Mitigation:** Tune poll interval vs server load

### Database Unavailable
- **Impact:** Complete system failure (no routing, no task queue)
- **Recovery:** Database restoration required
- **Future:** Consider in-memory fallback for read-only tools

---

## Future Enhancements

### 1. Real-Time Task Delivery
Replace polling with WebSocket/SSE for lower latency.

### 2. Worker Load Balancing
If multiple workers provide the same tool, route to least-loaded worker.

### 3. Tool Versioning
Support multiple versions of the same tool for gradual rollouts.

### 4. Caching Layer
Cache results of deterministic tools to reduce execution overhead.

### 5. Tool Composition
Allow tools to call other tools, enabling higher-level abstractions.

---

## References

### Key Files to Explore

**Harness Layer:**
- `harness/claude-code-harness.ts` (assumed location)
- `harness/vercel-harness.ts` (assumed location)
- `harness/schema-conversion.ts` (assumed location)

**Routing Layer:**
- `app/lib/worker-tools.ts`
- `app/lib/mcp/executor.ts`
- `app/lib/registry/workers.ts`

**Worker Layer:**
- `worker/src/runtime.ts`
- `worker/src/plugins/registry.ts`
- `worker/src/stream/connection.ts`

### Related Documentation
- [Worker App Integration](./worker-app-integration.md)
- [Worker Implementation Plan](./worker-implementation-plan.md)
- [Agent Harness Abstraction Design](./agent-harness-abstraction-design.md)

---

## Glossary

| Term | Definition |
|------|------------|
| **Harness** | Layer that exposes tools to Claude Code agent |
| **MCP** | Model Context Protocol - standard for AI tool integration |
| **Plugin** | Executable module that implements a tool |
| **PluginRegistry** | Worker-side registry of available plugins |
| **Worker** | Background process that executes tools |
| **Tool** | Function callable by Claude Code (e.g., `task_create`) |
| **Routing Layer** | App server component that maps tools to workers |
| **toolToWorkerMap** | Mapping of tool name to worker ID |
| **Polling** | Workers periodically check for new tasks |

---

## ASCII Art Summary

```
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃                                                            ┃
┃              🛠️  REMY TOOL ARCHITECTURE  🛠️                ┃
┃                                                            ┃
┃  Claude Code ──▶ Harness ──▶ Router ──▶ Worker ──▶ Plugin ┃
┃                    │           │          │                ┃
┃                    │           │          └─ Polls tasks   ┃
┃                    │           └─ Maps tools to workers    ┃
┃                    └─ Exposes tools to agent               ┃
┃                                                            ┃
┃  🎯 3 Layers | 🔌 Plugin-Based | 📊 Database-Backed        ┃
┃                                                            ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
```

**End of Report**
