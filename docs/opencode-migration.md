# OpenCode Migration: Design Specification

## Executive Summary

This document specifies the migration of Remy's agent execution layer from a custom Anthropic SDK implementation to OpenCode as the LLM orchestration backend. The hub will expose its worker tools to OpenCode via an MCP server, enabling multi-provider support, subscription access (Claude Max, Copilot), and battle-tested agent capabilities while preserving Remy's distributed worker architecture.

---

## Current Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Hub Server                           │
│  ┌──────────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │   AgentRunner    │  │   PGlite     │  │ StreamManager │  │
│  │ (Anthropic SDK)  │  │  (threads,   │  │   (SSE)       │  │
│  │                  │  │   messages)  │  │               │  │
│  └────────┬─────────┘  └──────────────┘  └───────────────┘  │
│           │                                      ▲           │
│           │ Direct LLM calls                     │           │
│           ▼                                      │           │
│  ┌──────────────────┐                           │           │
│  │  Tool Routing    │───────────────────────────┤           │
│  │  (find worker,   │  Publish tool.call        │           │
│  │   dispatch)      │                           │           │
│  └──────────────────┘                           │           │
└─────────────────────────────────────────────────┼───────────┘
                                                  │
        ┌─────────────────────────────────────────┤
        │                                         │
        ▼                                         ▼
   ┌─────────┐                            ┌──────────┐
   │ Worker  │  ◄─── SSE Commands ───────►│  Client  │
   │ (tools) │  ───► SSE Events ─────────►│  (TUI)   │
   └─────────┘                            └──────────┘
```

**Limitations:**

- Single provider (Anthropic only)
- No subscription support (Claude Max, Copilot)
- Custom agent loop maintenance burden
- Missing OpenCode features (undo/redo, compaction, etc.)

---

## Target Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Hub Server                                      │
│  ┌────────────────────────────────────────────────────────────────────────┐ │
│  │                        MCP Server Layer                                 │ │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌────────────────────────┐  │ │
│  │  │  Tool Registry  │  │  Tool Executor  │  │  Approval Integration  │  │ │
│  │  │  (MCP tools/    │  │  (Route to      │  │  (MCP approval flow)   │  │ │
│  │  │   list)         │  │   workers)      │  │                        │  │ │
│  │  └─────────────────┘  └─────────────────┘  └────────────────────────┘  │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
│           ▲                                                                  │
│           │ MCP Protocol (stdio or HTTP)                                    │
│           │                                                                  │
│  ┌────────┴───────────────────────────────────────────────────────────────┐ │
│  │                    OpenCode Server (Sidecar)                            │ │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────────┐  │ │
│  │  │ Multi-      │  │ Built-in    │  │ Session     │  │ Subscriptions │  │ │
│  │  │ Provider    │  │ Tools       │  │ Management  │  │ (Max/Copilot) │  │ │
│  │  │ (75+)       │  │ (file, bash)│  │             │  │               │  │ │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └───────────────┘  │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
│           ▲                                                                  │
│           │ OpenCode SDK (HTTP)                                             │
│           │                                                                  │
│  ┌────────┴───────┐  ┌──────────────┐  ┌───────────────────────────────┐   │
│  │  Hub Adapter   │  │   PGlite     │  │      StreamManager            │   │
│  │  (SDK Client)  │  │   (sync)     │  │      (SSE to clients)         │   │
│  └────────────────┘  └──────────────┘  └───────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
           ▲                                                    ▲
           │                                                    │
           ▼                                                    ▼
      ┌─────────┐                                        ┌──────────┐
      │ Worker  │  ◄─── SSE Commands ────────────────────│  Client  │
      │ (tools) │  ───► SSE Events ──────────────────────│  (TUI)   │
      └─────────┘                                        └──────────┘
```

---

## Why This Architecture is Better

### 1. Multi-Provider Support

| Before                 | After                       |
| ---------------------- | --------------------------- |
| Anthropic only         | 75+ providers via AI SDK    |
| Custom API integration | Automatic via OpenCode      |
| No model switching     | Per-request model selection |

```typescript
// Before: Hardcoded to Anthropic
const client = new Anthropic({ apiKey: config.apiKey });

// After: Any provider, any model
await client.session.prompt({
  path: { id: session.id },
  body: {
    model: { providerID: "openai", modelID: "gpt-4o" }, // or any provider
    parts: [{ type: "text", text: userMessage }],
  },
});
```

### 2. Subscription Support

OpenCode handles OAuth and subscription-based access:

- **Claude Max**: Personal subscription with higher limits
- **GitHub Copilot**: Use existing Copilot subscription
- **OpenCode Zen**: Curated, tested models

```jsonc
// opencode.json - configured once, works everywhere
{
  "provider": {
    "anthropic": {
      // Claude Max subscription - no API key needed
    },
    "copilot": {
      // GitHub Copilot subscription
    },
  },
}
```

### 3. Battle-Tested Agent Loop

OpenCode provides features we'd otherwise build ourselves:

| Feature                      | Custom Build Time | OpenCode Provides |
| ---------------------------- | ----------------- | ----------------- |
| Undo/Redo                    | 2 weeks           | Yes               |
| Context Compaction           | 1 week            | Yes               |
| File tools (read/write/edit) | 1 week            | Yes               |
| Bash execution               | 3 days            | Yes               |
| Glob/Grep search             | 3 days            | Yes               |
| LSP integration              | 2 weeks           | Yes               |
| Session management           | 1 week            | Yes               |
| MCP client                   | 1 week            | Yes               |

### 4. Preserved Worker Architecture

Our distributed worker system remains intact:

- Workers still connect to hub via SSE
- Workers still execute domain-specific tools (iMessage, calendar, etc.)
- Hub still manages worker registry and routing
- Hub still handles our custom approval flow

### 5. Extensibility

OpenCode's plugin system provides hooks we need:

```typescript
// Hook into tool execution for custom approval flow
"tool.execute.before": async (input, output) => {
  if (isRemyWorkerTool(input.tool)) {
    const decision = await remyApprovalManager.request(input)
    if (decision !== "approved") throw new Error("Denied")
  }
}
```

---

## Component Design

### 1. MCP Server (`packages/hub/src/mcp/`)

The hub exposes worker tools to OpenCode via MCP.

#### Structure

```
packages/hub/src/mcp/
├── server.ts          # MCP server entry point
├── tools.ts           # Dynamic tool listing from worker registry
├── executor.ts        # Route MCP calls to workers
├── approval.ts        # MCP-compatible approval flow
└── transport.ts       # Stdio or HTTP transport
```

#### MCP Server Implementation

```typescript
// packages/hub/src/mcp/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getOnlineWorkers } from "../registry/workers.js";
import { routeToolCall } from "../agent/tools.js";
import { ApprovalManager } from "../approval/manager.js";

export interface RemyMcpServerConfig {
  db: Database;
  streamManager: StreamManager;
  approvalManager: ApprovalManager;
}

export async function createRemyMcpServer(config: RemyMcpServerConfig) {
  const server = new McpServer({
    name: "remy-workers",
    version: "1.0.0",
  });

  // Dynamic tool listing from worker registry
  server.setRequestHandler("tools/list", async () => {
    const workers = await getOnlineWorkers(config.db);

    return {
      tools: workers.flatMap((worker) =>
        worker.tools.map((tool) => ({
          name: `remy:${worker.id}:${tool.name}`,
          description: tool.description,
          inputSchema: tool.inputSchema,
          // Preserve annotations for approval decisions
          annotations: tool.annotations,
        })),
      ),
    };
  });

  // Route tool calls to workers
  server.setRequestHandler("tools/call", async (request) => {
    const { name, arguments: args } = request.params;

    // Parse tool name: remy:workerId:toolName
    const [prefix, workerId, toolName] = name.split(":");
    if (prefix !== "remy") {
      throw new Error(`Unknown tool prefix: ${prefix}`);
    }

    // Get tool definition for approval check
    const worker = await getWorker(config.db, workerId);
    const toolDef = worker.tools.find((t) => t.name === toolName);

    // Check if approval is required
    if (toolDef?.annotations?.destructiveHint) {
      const decision = await config.approvalManager.requestApprovalMcp(
        workerId,
        toolName,
        args,
        toolDef,
      );

      if (decision.status !== "approved") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: {
                  code: "approval_denied",
                  message: `Tool execution ${decision.status}`,
                },
              }),
            },
          ],
          isError: true,
        };
      }
    }

    // Execute via worker
    const result = await executeOnWorker(
      config.streamManager,
      workerId,
      toolName,
      args,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result),
        },
      ],
      isError: !!result.error,
    };
  });

  return server;
}
```

#### Tool Executor

```typescript
// packages/hub/src/mcp/executor.ts
import type { StreamManager } from "../streams/index.js";
import type { ToolResultEvent } from "@remy/core/protocol/worker";

const pendingCalls = new Map<
  string,
  {
    resolve: (result: ToolResultEvent) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }
>();

export async function executeOnWorker(
  streamManager: StreamManager,
  workerId: string,
  toolName: string,
  args: unknown,
  timeoutMs = 30000,
): Promise<ToolResultEvent> {
  const callId = generateId("tc");

  // Send command to worker
  streamManager.publish("worker", workerId, {
    type: "tool.call",
    callId,
    tool: toolName,
    arguments: args,
  });

  // Wait for result with timeout
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingCalls.delete(callId);
      reject(new Error(`Tool execution timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    pendingCalls.set(callId, { resolve, reject, timeout });
  });
}

// Called when worker sends tool.result event
export function handleWorkerResult(result: ToolResultEvent): void {
  const pending = pendingCalls.get(result.callId);
  if (pending) {
    clearTimeout(pending.timeout);
    pending.resolve(result);
    pendingCalls.delete(result.callId);
  }
}
```

### 2. Hub Adapter (`packages/hub/src/adapter/`)

Bridges OpenCode SDK to our existing systems.

```
packages/hub/src/adapter/
├── index.ts           # OpenCode client wrapper
├── session-sync.ts    # Sync OpenCode sessions to PGlite
├── event-bridge.ts    # Forward OpenCode events to clients
└── config.ts          # OpenCode configuration
```

#### OpenCode Client Wrapper

```typescript
// packages/hub/src/adapter/index.ts
import { createOpencodeClient, type Client } from "@opencode-ai/sdk";
import type { StreamManager } from "../streams/index.js";
import type { Database } from "../db/client.js";
import { syncSession, syncMessage } from "./session-sync.js";
import { bridgeEvents } from "./event-bridge.js";

export interface OpencodeAdapter {
  client: Client;
  runConversation(threadId: string, userMessage: string): Promise<string>;
  continueConversation(threadId: string): Promise<string>;
  cancelConversation(threadId: string): Promise<void>;
}

export async function createOpencodeAdapter(
  db: Database,
  streamManager: StreamManager,
  config: { baseUrl: string },
): Promise<OpencodeAdapter> {
  const client = createOpencodeClient({
    baseUrl: config.baseUrl,
  });

  return {
    client,

    async runConversation(threadId: string, userMessage: string) {
      // Create or get OpenCode session
      let session = await getSessionForThread(db, threadId);
      if (!session) {
        const created = await client.session.create({
          body: { title: threadId },
        });
        session = created;
        await linkSessionToThread(db, threadId, session.id);
      }

      // Start event bridging for real-time updates
      const eventStream = await client.event.subscribe();
      const stopBridging = bridgeEvents(eventStream, streamManager, threadId);

      try {
        // Send prompt and wait for response
        const result = await client.session.prompt({
          path: { id: session.id },
          body: {
            parts: [{ type: "text", text: userMessage }],
          },
        });

        // Sync result to our database
        await syncMessage(db, threadId, result);

        // Extract assistant response
        const textPart = result.parts.find((p) => p.type === "text");
        return textPart?.text || "";
      } finally {
        stopBridging();
      }
    },

    async cancelConversation(threadId: string) {
      const session = await getSessionForThread(db, threadId);
      if (session) {
        await client.session.abort({ path: { id: session.id } });
      }
    },
  };
}
```

#### Event Bridge

```typescript
// packages/hub/src/adapter/event-bridge.ts
import type { StreamManager } from "../streams/index.js";

export function bridgeEvents(
  eventStream: AsyncIterable<any>,
  streamManager: StreamManager,
  threadId: string,
): () => void {
  let stopped = false;

  const bridge = async () => {
    for await (const event of eventStream) {
      if (stopped) break;

      // Get all clients subscribed to this thread
      const clients = streamManager
        .getConnectedEntities()
        .filter((e) => e.type === "client");

      // Map OpenCode events to Remy client events
      switch (event.type) {
        case "message.updated":
          for (const client of clients) {
            streamManager.publish("client", client.id, {
              type: "message",
              message: mapOpenCodeMessage(event.properties),
            });
          }
          break;

        case "tool.execute.before":
          for (const client of clients) {
            streamManager.publish("client", client.id, {
              type: "tool.calling",
              callId: event.properties.callId,
              tool: event.properties.tool,
            });
          }
          break;

        case "tool.execute.after":
          for (const client of clients) {
            streamManager.publish("client", client.id, {
              type: "tool.result",
              callId: event.properties.callId,
              result: event.properties.result,
              error: event.properties.error,
            });
          }
          break;

        case "session.idle":
          for (const client of clients) {
            streamManager.publish("client", client.id, {
              type: "thread.completed",
              threadId,
            });
          }
          break;
      }
    }
  };

  bridge().catch(console.error);

  return () => {
    stopped = true;
  };
}
```

### 3. Approval Integration

OpenCode doesn't have our approval flow built-in, but we can integrate via:

1. **MCP-level approval**: Check before executing Remy worker tools
2. **Plugin hooks**: Use `tool.execute.before` for all tools

```typescript
// packages/hub/src/mcp/approval.ts
import type { ApprovalManager } from "../approval/manager.js";
import type { ToolDefinition } from "@remy/core/types/tool";

export async function requestApprovalMcp(
  approvalManager: ApprovalManager,
  workerId: string,
  toolName: string,
  args: unknown,
  toolDef: ToolDefinition,
): Promise<{ status: "approved" | "denied" | "expired" }> {
  // Create a synthetic tool call for our approval system
  const toolCall = {
    id: generateId("tc"),
    threadId: getCurrentThreadId(), // From MCP context
    tool: toolName,
    arguments: args,
    workerId,
    status: "pending" as const,
    createdAt: new Date(),
  };

  // Use existing approval flow
  const decision = await approvalManager.requestApproval(toolCall, toolDef);

  return decision;
}
```

### 4. OpenCode Configuration

```jsonc
// opencode.json (at project root or ~/.config/opencode/)
{
  "$schema": "https://opencode.ai/config.json",

  // MCP server for Remy workers
  "mcp": {
    "remy": {
      "type": "local",
      "command": ["bun", "run", "packages/hub/src/mcp/server.ts"],
      "enabled": true,
    },
  },

  // Disable OpenCode's built-in tools that overlap with Remy workers
  // (optional - can keep both)
  "tools": {
    // Keep OpenCode's file tools for local operations
    "read": true,
    "write": true,
    "edit": true,
    "bash": true,
    "glob": true,
    "grep": true,

    // Remy worker tools are prefixed with remy:*
    "remy:*": true,
  },

  // Provider configuration
  "provider": {
    "anthropic": {
      // Uses Claude Max subscription if authenticated
    },
    "copilot": {
      // Uses GitHub Copilot subscription
    },
  },

  // Default model
  "model": "anthropic/claude-sonnet-4-20250514",
}
```

---

## Deployment Architecture

### Option A: Sidecar Process (Recommended)

```
┌─────────────────────────────────────────────────────┐
│                    Host Machine                      │
│  ┌───────────────────────────────────────────────┐  │
│  │              Process Manager                   │  │
│  │  (systemd, pm2, docker-compose, etc.)         │  │
│  └───────────────────────────────────────────────┘  │
│         │                        │                   │
│         ▼                        ▼                   │
│  ┌─────────────────┐     ┌─────────────────────┐   │
│  │   Hub Server    │     │   OpenCode Server   │   │
│  │   Port 3000     │ ◄──►│   Port 4096         │   │
│  │                 │     │                     │   │
│  │ - MCP Server    │     │ - LLM Provider      │   │
│  │ - Worker Mgmt   │     │ - Built-in Tools    │   │
│  │ - Client SSE    │     │ - Session Storage   │   │
│  │ - Approvals     │     │                     │   │
│  └─────────────────┘     └─────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

**Startup script:**

```bash
#!/bin/bash
# start.sh

# Start OpenCode server (headless)
opencode serve --port 4096 &
OPENCODE_PID=$!

# Wait for OpenCode to be ready
while ! curl -s http://localhost:4096/health > /dev/null; do
  sleep 0.5
done

# Start Hub server
OPENCODE_URL=http://localhost:4096 bun run packages/hub/src/index.ts &
HUB_PID=$!

# Handle shutdown
trap "kill $OPENCODE_PID $HUB_PID" EXIT
wait
```

### Option B: Docker Compose

```yaml
# docker-compose.yml
version: "3.8"

services:
  opencode:
    image: ghcr.io/sst/opencode
    command: ["serve", "--port", "4096", "--hostname", "0.0.0.0"]
    ports:
      - "4096:4096"
    volumes:
      - opencode-data:/root/.local/share/opencode
      - ./opencode.json:/app/opencode.json
    environment:
      - ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}

  hub:
    build: .
    ports:
      - "3000:3000"
    environment:
      - OPENCODE_URL=http://opencode:4096
      - DATABASE_URL=/data/remy.db
    volumes:
      - hub-data:/data
    depends_on:
      - opencode

volumes:
  opencode-data:
  hub-data:
```

---

## Migration Path

### Phase 1: MCP Server (Week 1)

1. **Create MCP server package structure**

   ```
   packages/hub/src/mcp/
   ├── server.ts
   ├── tools.ts
   ├── executor.ts
   └── transport.ts
   ```

2. **Implement `tools/list` handler**
   - Query worker registry for online workers
   - Aggregate and format tools for MCP

3. **Implement `tools/call` handler**
   - Parse tool name to extract worker ID
   - Route to worker via existing StreamManager
   - Return result in MCP format

4. **Test MCP server standalone**
   - Use MCP Inspector or claude CLI
   - Verify tools appear correctly
   - Test tool execution flow

### Phase 2: OpenCode Integration (Week 2)

1. **Add OpenCode as dependency**

   ```bash
   bun add @opencode-ai/sdk
   ```

2. **Create OpenCode adapter**
   - Wrap OpenCode SDK client
   - Map sessions to threads
   - Handle message flow

3. **Create event bridge**
   - Subscribe to OpenCode events
   - Forward to Remy clients via SSE
   - Map event types

4. **Update hub startup**
   - Check for OpenCode server availability
   - Fall back to direct mode if unavailable

### Phase 3: Approval Integration (Week 3)

1. **Extend ApprovalManager for MCP**
   - Add MCP-aware approval request method
   - Handle approval in tool execution context

2. **Create OpenCode plugin (optional)**
   - Hook into `tool.execute.before`
   - Check approval for non-Remy tools

3. **Test full approval flow**
   - Remy worker tool → MCP → Approval → Execute
   - Verify client receives approval request
   - Verify approval/denial affects execution

### Phase 4: Session Sync (Week 4)

1. **Implement session sync**
   - Map OpenCode sessions to Remy threads
   - Sync messages bidirectionally
   - Handle tool call records

2. **Add session listing**
   - Show OpenCode sessions in client
   - Support session resume

3. **Implement undo/redo passthrough**
   - Forward `/undo` commands to OpenCode
   - Sync state after undo

### Phase 5: Cleanup & Polish (Week 5)

1. **Remove old AgentRunner**
   - Delete `packages/hub/src/agent/runner.ts`
   - Remove Anthropic SDK dependency

2. **Update documentation**
   - New architecture diagrams
   - Deployment guides
   - Configuration reference

3. **Add fallback mode**
   - Direct LLM mode for offline/testing
   - Environment flag to switch modes

---

## Configuration Reference

### Environment Variables

```bash
# OpenCode server location
OPENCODE_URL=http://localhost:4096

# Mode selection
REMY_AGENT_MODE=opencode  # or "direct" for standalone

# MCP server config
REMY_MCP_TRANSPORT=stdio  # or "http"
REMY_MCP_PORT=4097        # for HTTP transport

# Fallback API key (for direct mode)
ANTHROPIC_API_KEY=sk-...
```

### Hub Config

```typescript
// packages/hub/src/config.ts
export interface HubConfig {
  // Agent mode
  agentMode: "opencode" | "direct";

  // OpenCode settings
  opencode: {
    url: string;
    timeout: number;
  };

  // MCP server settings
  mcp: {
    transport: "stdio" | "http";
    port?: number;
  };

  // Existing config...
  db: { path: string };
  server: { port: number; host: string };
  approval: { defaultTimeoutMs: number };
}
```

---

## Risk Assessment

### Risks & Mitigations

| Risk                        | Likelihood | Impact | Mitigation                                 |
| --------------------------- | ---------- | ------ | ------------------------------------------ |
| OpenCode server instability | Medium     | High   | Health checks, auto-restart, fallback mode |
| MCP protocol changes        | Low        | Medium | Pin OpenCode version, integration tests    |
| Performance overhead        | Medium     | Medium | Local communication, connection pooling    |
| Feature gaps in OpenCode    | Low        | Low    | Custom tools via MCP/plugins               |
| Session sync complexity     | Medium     | Medium | Eventual consistency, conflict resolution  |

### Fallback Strategy

If OpenCode integration fails, the system can fall back to direct mode:

```typescript
// packages/hub/src/adapter/index.ts
export async function createAgentAdapter(config: HubConfig) {
  if (config.agentMode === "opencode") {
    try {
      const adapter = await createOpencodeAdapter(config);
      await adapter.client.project.current(); // Health check
      return adapter;
    } catch (error) {
      console.warn("OpenCode unavailable, falling back to direct mode");
    }
  }

  // Fallback to existing AgentRunner
  return createDirectAdapter(config);
}
```

---

## Success Criteria

### Must Have

- [ ] Worker tools accessible via OpenCode's MCP integration
- [ ] Multi-provider model selection working
- [ ] Approval flow functional for destructive operations
- [ ] Real-time updates flowing to clients
- [ ] No regression in existing functionality

### Should Have

- [ ] Session persistence and resume
- [ ] Undo/redo support via OpenCode
- [ ] Context compaction working
- [ ] Subscription auth (Claude Max, Copilot)

### Nice to Have

- [ ] OpenCode TUI as alternative client
- [ ] Shared session viewing
- [ ] Custom OpenCode plugins for Remy features

---

## Appendix: API Mappings

### OpenCode Session API → Remy Thread

| OpenCode           | Remy              | Notes                    |
| ------------------ | ----------------- | ------------------------ |
| `session.id`       | `thread.id`       | Linked via mapping table |
| `session.title`    | `thread.title`    | Synced                   |
| `session.messages` | `thread.messages` | Synced on completion     |
| `session.status`   | `thread.status`   | Mapped: idle→completed   |

### MCP Tool Format → Remy Tool Format

```typescript
// MCP format (from worker)
{
  name: "remy:wk_macbook:fs.read",
  description: "Read file contents",
  inputSchema: { /* JSON Schema */ },
  annotations: {
    destructiveHint: false,
    readOnlyHint: true,
  }
}

// Remy worker format (internal)
{
  name: "fs.read",
  description: "Read file contents",
  inputSchema: { /* JSON Schema */ },
  annotations: {
    destructiveHint: false,
    readOnlyHint: true,
  }
}
```

### Event Type Mappings

| OpenCode Event        | Remy Client Event    |
| --------------------- | -------------------- |
| `message.updated`     | `message`            |
| `tool.execute.before` | `tool.calling`       |
| `tool.execute.after`  | `tool.result`        |
| `session.idle`        | `thread.completed`   |
| `session.error`       | `thread.error`       |
| `permission.updated`  | `approval.requested` |

---

## References

- [OpenCode SDK Documentation](https://opencode.ai/docs/sdk/)
- [OpenCode Server Documentation](https://opencode.ai/docs/server/)
- [OpenCode Plugins Documentation](https://opencode.ai/docs/plugins/)
- [MCP Specification](https://modelcontextprotocol.io/)
- [PACS v0.2 Specification](../spec.md)
- [Current Remy Design](./design.md)
