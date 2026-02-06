# Remy → Pi Migration Plan

> **Goal**: Migrate Remy to be built on top of Pi while keeping Zero as the source of truth for state and data persistence.

**Created**: 2026-02-05
**Status**: Ready for execution

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Architecture Overview](#architecture-overview)
3. [Current System Analysis](#current-system-analysis)
4. [Target Architecture](#target-architecture)
5. [Migration Phases](#migration-phases)
6. [Detailed Implementation](#detailed-implementation)
7. [Code to Remove](#code-to-remove)
8. [Testing Strategy](#testing-strategy)
9. [Rollback Plan](#rollback-plan)

---

## Executive Summary

This migration transforms Remy from a multi-harness agent system into a Pi-native application. The key value proposition is **malleable software** - the agent can write its own extensions, creating a self-improving system.

### Key Principles

1. **Pi as the agent runtime** - All LLM interactions, tool execution, and agent logic flow through Pi
2. **Zero as the source of truth** - All state persists to PostgreSQL via Zero (unchanged)
3. **Extensions for malleability** - The agent can create/modify Pi extensions at runtime
4. **Worker system preserved** - Existing worker tools continue to function

### What Changes

| Component | Before | After |
|-----------|--------|-------|
| LLM Calls | Vercel AI SDK / Claude Agent SDK | Pi (pi-ai) |
| Agent Runtime | Custom harness abstraction | Pi SDK mode |
| Tool System | AI SDK Tool format | Pi ToolDefinition |
| Extensions | N/A | Pi extension system |
| Multi-provider | Anthropic only | 18+ providers |

### What Stays The Same

- Zero + PostgreSQL data layer
- Worker registration and tool execution
- Permission/approval system
- SSE streaming via `streamingManager`
- All frontend components
- API route structure

---

## Architecture Overview

### Current Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    REMY (Current)                           │
├─────────────────────────────────────────────────────────────┤
│  React UI ←→ Zero Cache ←→ PostgreSQL                       │
│       ↓                                                     │
│  POST /api/threads/:id/run                                  │
│       ↓                                                     │
│  createHarness(type)                                        │
│       ├─→ VercelHarness (@ai-sdk/anthropic)                │
│       └─→ ClaudeCodeHarness (@anthropic-ai/claude-agent-sdk)│
│       ↓                                                     │
│  AgentEvent stream → handleAgentEvent → Zero + SSE         │
│       ↓                                                     │
│  Worker Tools (poll/submit pattern)                         │
└─────────────────────────────────────────────────────────────┘
```

### Target Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    REMY (Pi-Based)                          │
├─────────────────────────────────────────────────────────────┤
│  React UI ←→ Zero Cache ←→ PostgreSQL                       │
│       ↓                                                     │
│  POST /api/threads/:id/run                                  │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              PI BRIDGE LAYER                         │   │
│  │  ZeroSessionManager (persists to Zero, not JSONL)   │   │
│  │  ZeroEventBridge (Pi events → Zero + SSE)           │   │
│  │  WorkerToolAdapter (worker tools → Pi format)       │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              PI RUNTIME                              │   │
│  │  pi-ai (18+ LLM providers)                          │   │
│  │  pi-coding-agent (SDK mode, in-memory sessions)     │   │
│  │  Extensions (malleable, agent-created)              │   │
│  └─────────────────────────────────────────────────────┘   │
│       ↓                                                     │
│  Worker Tools (unchanged poll/submit pattern)              │
└─────────────────────────────────────────────────────────────┘
```

---

## Current System Analysis

### Zero + PostgreSQL Integration

**Data Flow**:
```
Client (Browser)
    ↓ useQuery() / zero.mutate.*
Zero Cache (Docker, port 4848)
    ↓ /api/zero/query, /api/zero/mutate
App Server (Vite, port 3000)
    ↓ zeroDrizzle adapter
PostgreSQL (port 5432)
    ↓ logical replication (WAL)
Zero Cache (updates replica)
    ↓ WebSocket
Client (receives updates)
```

**Key Configuration** (`docker-compose.yml`):
```yaml
zero-cache:
  image: rocicorp/zero:0.25.7
  environment:
    ZERO_UPSTREAM_DB: postgresql://...@host.docker.internal:5432/remy
    ZERO_REPLICA_FILE: /data/zero.db
    ZERO_QUERY_URL: http://host.docker.internal:3000/api/zero/query
    ZERO_MUTATE_URL: http://host.docker.internal:3000/api/zero/mutate
```

**Database Schema** (11 tables):
- `threads` - Conversation containers with status, plan, approval tracking
- `messages` - User/assistant messages
- `messageParts` - Atomic message components (text, tool_call, tool_result, reasoning)
- `workers` - Connected tool executors
- `approvals` - Human-in-the-loop approval requests
- `schedules` / `scheduleRuns` - Cron tasks
- `tasks` - External task tracking
- `settings` - Key-value config
- `habits` / `habitEntries` - Habit tracking

### Files That Depend on Current Agent System

**Direct Dependencies** (9 files):

| File | Imports | Purpose |
|------|---------|---------|
| `routes/api/threads/$threadId.run.ts` | `createAgent`, `runAgentWithHarness`, `HarnessType` | Thread execution endpoint |
| `scheduler/executor.ts` | `createAgent`, `runAgentWithHarness`, `HarnessType` | Scheduled workflow execution |
| `agent/harness/vercel.ts` | `@ai-sdk/anthropic`, `ai` | Vercel AI SDK harness |
| `agent/harness/claude-code.ts` | `@anthropic-ai/claude-agent-sdk` | Claude Code SDK harness |
| `agent/model-factory.ts` | `@ai-sdk/anthropic` | Model instantiation |
| `agent/title-generator.ts` | `@ai-sdk/anthropic`, `@anthropic-ai/claude-agent-sdk` | Thread title generation |
| `agent/plan-generator.ts` | `@ai-sdk/anthropic`, `@anthropic-ai/claude-agent-sdk` | Plan generation |
| `agent/worker-tools.ts` | `ai` (Tool type) | Worker tool conversion |
| `agent/plan-tracker.ts` | `ai` (Tool type) | Plan step tracking tool |
| `agent/thread-control.ts` | `ai` (Tool type) | User input request tool |

**Environment Variables**:
- `AGENT_HARNESS` - "vercel" or "claude-code" (default: "claude-code")
- `ANTHROPIC_API_KEY` - Required for Vercel AI SDK
- `CLAUDE_CODE_EXECUTABLE` - Path to Claude CLI
- `MODEL_ID` - Model identifier (default: "claude-sonnet-4-20250514")

### NPM Dependencies to Address

```json
{
  "@ai-sdk/anthropic": "3.0.13",      // REMOVE
  "@anthropic-ai/claude-agent-sdk": "0.2.12",  // REMOVE
  "ai": "6.0.34",                      // KEEP (utilities)
  "zod": "4.3.5"                       // KEEP
}
```

**Add**:
```json
{
  "@mariozechner/pi-ai": "latest",
  "@mariozechner/pi-coding-agent": "latest",
  "@sinclair/typebox": "latest"
}
```

---

## Target Architecture

### Pi SDK Integration

Pi supports **SDK mode** with in-memory sessions:

```typescript
import {
  createAgentSession,
  SessionManager,
  AuthStorage,
  ModelRegistry
} from "@mariozechner/pi-coding-agent";

const { session } = await createAgentSession({
  sessionManager: SessionManager.inMemory(),  // Zero handles persistence
  authStorage: new AuthStorage(),
  modelRegistry: new ModelRegistry(authStorage),
  customTools: piTools,
});

// Stream events
session.subscribe((event) => {
  // Translate to Zero mutations + SSE
});

// Send prompt
await session.prompt(userMessage);
```

### Extension System

Pi extensions are TypeScript files that can:
- Register tools via `pi.registerTool()`
- Register commands via `pi.registerCommand()`
- Listen to events via `pi.on()`

**The agent can create extensions for itself**, enabling malleable software:

```typescript
// Built-in tool that lets the agent create extensions
const createExtensionTool = {
  name: "create_extension",
  description: "Create a new Pi extension to add capabilities",
  parameters: Type.Object({
    name: Type.String(),
    description: Type.String(),
    code: Type.String(),
  }),
  async execute(id, params, ...) {
    // 1. Validate code
    // 2. Save to ~/.remy/extensions/
    // 3. Store in Zero for versioning
    // 4. Hot-reload
  }
};
```

---

## Migration Phases

### Phase 1: Pi Integration Layer (Week 1-2)

**Goal**: Get Pi running alongside existing harness, validate the approach.

**Tasks**:
1. Install Pi packages
2. Create `PiHarness` implementing existing `AgentHarness` interface
3. Add "pi" as a `HarnessType` option
4. Test with existing infrastructure (Zero, workers, streaming)

**Deliverables**:
- [ ] `packages/app/src/agent/harness/pi.ts` - Pi harness implementation
- [ ] Updated `packages/app/src/agent/harness/index.ts` - Factory includes Pi
- [ ] Environment variable `AGENT_HARNESS=pi` works

**Validation**:
- [ ] Text streaming works
- [ ] Tool calls execute on workers
- [ ] Reasoning/thinking blocks display
- [ ] Zero persists all state

### Phase 2: Deep Pi Integration (Week 3-4)

**Goal**: Replace harness abstraction with direct Pi integration.

**Tasks**:
1. Create `ZeroSessionManager` for Pi session persistence
2. Create `ZeroEventBridge` for event translation
3. Remove harness abstraction layer
4. Update all call sites to use Pi directly

**Deliverables**:
- [ ] `packages/app/src/pi/session.ts` - ZeroSessionManager
- [ ] `packages/app/src/pi/event-bridge.ts` - Event translation
- [ ] `packages/app/src/pi/tool-adapter.ts` - Worker tool conversion
- [ ] `packages/app/src/pi/index.ts` - Main integration
- [ ] Remove `packages/app/src/agent/harness/` directory

### Phase 3: Extension System (Week 5-6)

**Goal**: Enable malleable software via extensions.

**Tasks**:
1. Add `extensions` table to database schema
2. Create extension management API routes
3. Build `create_extension` tool
4. Add extension management UI

**Deliverables**:
- [ ] Database migration for `extensions` table
- [ ] `POST /api/extensions` - Create extension
- [ ] `GET /api/extensions` - List extensions
- [ ] `DELETE /api/extensions/:id` - Delete extension
- [ ] `create_extension` tool for agent
- [ ] Extensions settings page in UI

### Phase 4: Multi-Provider & Polish (Week 7-8)

**Goal**: Leverage Pi's full capabilities.

**Tasks**:
1. Add LLM provider selection UI
2. Implement conversation branching
3. Remove deprecated code
4. Documentation

**Deliverables**:
- [ ] Provider selection in settings
- [ ] Branch/fork UI for conversations
- [ ] All deprecated code removed
- [ ] Updated README/docs

---

## Detailed Implementation

### Phase 1: PiHarness Implementation

**File**: `packages/app/src/agent/harness/pi.ts`

```typescript
/**
 * Pi Agent Harness Implementation
 *
 * Implements AgentHarness using Pi's SDK mode with in-memory sessions.
 * Bridges Pi events to the existing AgentEvent format.
 */

import {
  createAgentSession,
  SessionManager,
  AuthStorage,
  ModelRegistry,
  type ToolDefinition,
  type AgentSession,
} from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";
import { Type } from "@sinclair/typebox";
import type {
  AgentEvent,
  AgentHarness,
  AgentRunParams,
  HarnessCapabilities,
  HarnessToolDefinition,
} from "./types";

export class PiHarness implements AgentHarness {
  private authStorage: AuthStorage;
  private modelRegistry: ModelRegistry;

  constructor() {
    this.authStorage = new AuthStorage();
    this.modelRegistry = new ModelRegistry(this.authStorage);
  }

  async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
    const { prompt, systemPrompt, tools, maxSteps, messages } = params;

    // Convert Remy tools to Pi format
    const piTools = this.convertTools(tools);

    // Create Pi session with in-memory storage (Zero handles persistence)
    const { session } = await createAgentSession({
      sessionManager: SessionManager.inMemory(),
      authStorage: this.authStorage,
      modelRegistry: this.modelRegistry,
      model: getModel("anthropic", process.env.MODEL_ID || "claude-sonnet-4-20250514"),
      customTools: piTools,
      resourceLoader: {
        systemPromptOverride: () => systemPrompt || undefined,
      },
    });

    // Create async queue for events
    const eventQueue: AgentEvent[] = [];
    let resolveWaiting: ((event: AgentEvent) => void) | null = null;
    let promptComplete = false;

    // Subscribe to Pi events
    session.subscribe((piEvent) => {
      const translated = this.translateEvent(piEvent);
      if (translated) {
        if (resolveWaiting) {
          resolveWaiting(translated);
          resolveWaiting = null;
        } else {
          eventQueue.push(translated);
        }
      }
    });

    // Start prompt execution
    const promptPromise = session.prompt(prompt).then(() => {
      promptComplete = true;
      // Push done event when prompt completes
      const doneEvent: AgentEvent = {
        type: "done",
        reason: "stop",
        timestamp: new Date(),
      };
      if (resolveWaiting) {
        resolveWaiting(doneEvent);
        resolveWaiting = null;
      } else {
        eventQueue.push(doneEvent);
      }
    });

    // Yield events as they arrive
    while (true) {
      if (eventQueue.length > 0) {
        const event = eventQueue.shift()!;
        yield event;
        if (event.type === "done") break;
      } else if (promptComplete && eventQueue.length === 0) {
        break;
      } else {
        // Wait for next event
        const event = await new Promise<AgentEvent>((resolve) => {
          resolveWaiting = resolve;
        });
        yield event;
        if (event.type === "done") break;
      }
    }
  }

  private translateEvent(piEvent: any): AgentEvent | null {
    const timestamp = new Date();

    if (piEvent.type === "message_update") {
      const { assistantMessageEvent } = piEvent;

      if (assistantMessageEvent?.type === "text_delta") {
        return {
          type: "text",
          content: assistantMessageEvent.text,
          timestamp,
        };
      }

      if (assistantMessageEvent?.type === "thinking_delta") {
        return {
          type: "reasoning",
          content: assistantMessageEvent.thinking,
          timestamp,
        };
      }
    }

    if (piEvent.type === "tool_execution_start") {
      return {
        type: "tool_call",
        toolCallId: piEvent.id,
        toolName: piEvent.name,
        arguments: piEvent.arguments || {},
        timestamp,
      };
    }

    if (piEvent.type === "tool_execution_complete") {
      return {
        type: "tool_result",
        toolCallId: piEvent.id,
        toolName: piEvent.name,
        result: piEvent.result?.content?.[0]?.text,
        error: piEvent.result?.isError ? piEvent.result?.content?.[0]?.text : undefined,
        timestamp,
      };
    }

    return null;
  }

  private convertTools(tools: Record<string, HarnessToolDefinition>): ToolDefinition[] {
    return Object.entries(tools).map(([name, tool]) => ({
      name,
      description: tool.description,
      parameters: this.jsonSchemaToTypeBox(tool.parameters),
      execute: async (id, params, signal, onUpdate, ctx) => {
        try {
          const result = await tool.execute(params as Record<string, unknown>);
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (error) {
          return {
            content: [{
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`
            }],
            isError: true,
          };
        }
      },
    }));
  }

  private jsonSchemaToTypeBox(schema: any): any {
    // Convert JSON Schema to TypeBox
    // This is a simplified version - expand as needed
    if (schema.type === "object") {
      const properties: Record<string, any> = {};
      for (const [key, value] of Object.entries(schema.properties || {})) {
        properties[key] = this.jsonSchemaToTypeBox(value);
      }
      return Type.Object(properties);
    }
    if (schema.type === "string") return Type.String();
    if (schema.type === "number") return Type.Number();
    if (schema.type === "boolean") return Type.Boolean();
    if (schema.type === "array") {
      return Type.Array(this.jsonSchemaToTypeBox(schema.items || {}));
    }
    return Type.Any();
  }

  getCapabilities(): HarnessCapabilities {
    return {
      streaming: true,
      toolApproval: true,
      conversationHistory: true,
      sessions: true,
    };
  }
}
```

**Update**: `packages/app/src/agent/harness/index.ts`

```typescript
import type { HarnessConfig, AgentHarness } from "./types";
import { VercelHarness } from "./vercel";
import { ClaudeCodeHarness } from "./claude-code";
import { PiHarness } from "./pi";

export function createHarness(config: HarnessConfig): AgentHarness {
  switch (config.type) {
    case "vercel":
      return new VercelHarness(config.vercel);
    case "claude-code":
      return new ClaudeCodeHarness();
    case "pi":
      return new PiHarness();
    default:
      throw new Error(`Unknown harness type: ${config.type}`);
  }
}

export * from "./types";
```

**Update**: `packages/app/src/agent/harness/types.ts`

```typescript
// Add "pi" to HarnessType
export type HarnessType = "vercel" | "claude-code" | "pi";
```

### Phase 2: ZeroSessionManager

**File**: `packages/app/src/pi/session.ts`

```typescript
/**
 * Zero Session Manager
 *
 * Custom Pi SessionManager that persists to Zero instead of JSONL files.
 * All conversation state is stored in PostgreSQL via Zero.
 */

import { createPart, updatePart, getPartsForMessage } from "@/db/queries/message-parts";
import { getThreadMessagesWithParts } from "@/db/queries/messages";
import { createId } from "@/lib/utils";

interface SessionEntry {
  id: string;
  parentId?: string;
  type: "user" | "assistant" | "tool_call" | "tool_result" | "thinking";
  role: "user" | "assistant" | "tool";
  content: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

export class ZeroSessionManager {
  private entries: SessionEntry[] = [];
  private nextPartIndex = 0;
  private entryToPartMap = new Map<string, string>(); // entryId -> partId

  constructor(
    private threadId: string,
    private messageId: string,
  ) {}

  /**
   * Load existing conversation from Zero
   */
  async load(): Promise<void> {
    const messages = await getThreadMessagesWithParts(this.threadId);

    for (const msg of messages) {
      if (!msg.parts) continue;

      for (const part of msg.parts) {
        const entry = this.partToEntry(part, msg.role as "user" | "assistant");
        this.entries.push(entry);
        this.entryToPartMap.set(entry.id, part.id);
      }
    }

    this.nextPartIndex = this.entries.length;
  }

  /**
   * Append a new entry (persists to Zero)
   */
  async appendEntry(entry: Omit<SessionEntry, "id">): Promise<string> {
    const entryId = createId();

    // Persist to Zero via message_parts
    const part = await createPart({
      messageId: this.messageId,
      partIndex: this.nextPartIndex++,
      type: this.entryTypeToPartType(entry.type),
      content: entry.content,
      status: "completed",
    });

    const fullEntry: SessionEntry = { ...entry, id: entryId };
    this.entries.push(fullEntry);
    this.entryToPartMap.set(entryId, part.id);

    return entryId;
  }

  /**
   * Get all entries in the session
   */
  getEntries(): SessionEntry[] {
    return this.entries;
  }

  /**
   * Get the most recent entry ID
   */
  getLeafId(): string | undefined {
    return this.entries[this.entries.length - 1]?.id;
  }

  /**
   * Get the branch leading to a target entry
   */
  getBranch(targetId?: string): SessionEntry[] {
    // For now, linear history (branching can be added later)
    if (!targetId) return this.entries;

    const targetIndex = this.entries.findIndex(e => e.id === targetId);
    if (targetIndex === -1) return this.entries;

    return this.entries.slice(0, targetIndex + 1);
  }

  private partToEntry(part: any, role: "user" | "assistant"): SessionEntry {
    return {
      id: part.id,
      type: this.partTypeToEntryType(part.type),
      role: part.type === "tool_result" ? "tool" : role,
      content: part.content || "",
      timestamp: new Date(part.created_at),
      metadata: {
        toolCallId: part.tool_call_id,
        toolName: part.tool_name,
        toolArguments: part.tool_arguments,
        toolResult: part.tool_result,
      },
    };
  }

  private entryTypeToPartType(type: SessionEntry["type"]): string {
    const map: Record<string, string> = {
      user: "text",
      assistant: "text",
      tool_call: "tool_call",
      tool_result: "tool_result",
      thinking: "reasoning",
    };
    return map[type] || "text";
  }

  private partTypeToEntryType(type: string): SessionEntry["type"] {
    const map: Record<string, SessionEntry["type"]> = {
      text: "assistant",
      tool_call: "tool_call",
      tool_result: "tool_result",
      reasoning: "thinking",
    };
    return map[type] || "assistant";
  }
}
```

### Phase 2: Event Bridge

**File**: `packages/app/src/pi/event-bridge.ts`

```typescript
/**
 * Zero Event Bridge
 *
 * Bridges Pi session events to Zero mutations and SSE streaming.
 */

import { createPart, updatePart } from "@/db/queries/message-parts";
import { streamingManager } from "@/streaming/manager";
import { createId } from "@/lib/utils";

interface EventBridgeOptions {
  messageId: string;
  threadId: string;
  onToolCall?: (toolName: string, args: Record<string, unknown>) => Promise<boolean>;
}

export class ZeroEventBridge {
  private messageId: string;
  private threadId: string;
  private nextPartIndex = 0;
  private currentTextContent = "";
  private currentTextPartId: string | null = null;
  private currentTextPartIndex = 0;
  private pendingToolCalls = new Map<string, { partIndex: number; partId: string }>();

  constructor(options: EventBridgeOptions) {
    this.messageId = options.messageId;
    this.threadId = options.threadId;
  }

  /**
   * Initialize the bridge (create initial text part)
   */
  async init(): Promise<void> {
    const part = await createPart({
      messageId: this.messageId,
      partIndex: 0,
      type: "text",
      status: "streaming",
      content: "",
    });

    this.currentTextPartId = part.id;
    this.currentTextPartIndex = 0;
    this.nextPartIndex = 1;

    streamingManager.addPart(this.messageId, 0, {
      type: "text",
      status: "streaming",
    });
  }

  /**
   * Handle a Pi session event
   */
  async handleEvent(piEvent: any): Promise<void> {
    if (piEvent.type === "message_update") {
      await this.handleMessageUpdate(piEvent);
    } else if (piEvent.type === "tool_execution_start") {
      await this.handleToolStart(piEvent);
    } else if (piEvent.type === "tool_execution_complete") {
      await this.handleToolComplete(piEvent);
    }
  }

  private async handleMessageUpdate(event: any): Promise<void> {
    const { assistantMessageEvent } = event;
    if (!assistantMessageEvent) return;

    if (assistantMessageEvent.type === "text_delta") {
      // Accumulate text
      this.currentTextContent += assistantMessageEvent.text;

      // Push delta to SSE
      streamingManager.pushDelta(
        this.messageId,
        this.currentTextPartIndex,
        assistantMessageEvent.text
      );
    }

    if (assistantMessageEvent.type === "thinking_delta") {
      // Handle reasoning/thinking content
      // For now, append to a reasoning part
      const partIndex = this.nextPartIndex++;

      await createPart({
        messageId: this.messageId,
        partIndex,
        type: "reasoning",
        status: "streaming",
        content: assistantMessageEvent.thinking,
      });

      streamingManager.addPart(this.messageId, partIndex, {
        type: "reasoning",
        status: "streaming",
      });

      streamingManager.pushDelta(this.messageId, partIndex, assistantMessageEvent.thinking);
    }
  }

  private async handleToolStart(event: any): Promise<void> {
    // Complete current text part before tool
    await this.completeCurrentTextPart();

    const partIndex = this.nextPartIndex++;

    const part = await createPart({
      messageId: this.messageId,
      partIndex,
      type: "tool_call",
      status: "pending",
      toolCallId: event.id,
      toolName: event.name,
      toolArguments: event.arguments,
    });

    this.pendingToolCalls.set(event.id, { partIndex, partId: part.id });

    streamingManager.addPart(this.messageId, partIndex, {
      type: "tool_call",
      status: "pending",
      tool_call_id: event.id,
      tool_name: event.name,
    });
  }

  private async handleToolComplete(event: any): Promise<void> {
    // Complete the tool_call part
    const pending = this.pendingToolCalls.get(event.id);
    if (pending) {
      await updatePart(pending.partId, { status: "completed" });
      streamingManager.completePart(this.messageId, pending.partIndex);
      this.pendingToolCalls.delete(event.id);
    }

    // Create tool_result part
    const partIndex = this.nextPartIndex++;
    const isError = event.result?.isError === true;
    const resultText = event.result?.content?.[0]?.text || "";

    await createPart({
      messageId: this.messageId,
      partIndex,
      type: "tool_result",
      status: "completed",
      toolCallId: event.id,
      toolName: event.name,
      toolResult: isError ? undefined : resultText,
      toolError: isError ? resultText : undefined,
    });

    streamingManager.addPart(this.messageId, partIndex, {
      type: "tool_result",
      status: "completed",
      tool_call_id: event.id,
      tool_name: event.name,
    });
    streamingManager.completePart(this.messageId, partIndex);

    // Start new text part for content after tool
    await this.startNewTextPart();
  }

  private async completeCurrentTextPart(): Promise<void> {
    if (this.currentTextPartId && this.currentTextContent) {
      await updatePart(this.currentTextPartId, {
        content: this.currentTextContent,
        status: "completed",
      });
      streamingManager.completePart(this.messageId, this.currentTextPartIndex);
    }
  }

  private async startNewTextPart(): Promise<void> {
    const partIndex = this.nextPartIndex++;
    const part = await createPart({
      messageId: this.messageId,
      partIndex,
      type: "text",
      status: "streaming",
      content: "",
    });

    this.currentTextPartId = part.id;
    this.currentTextPartIndex = partIndex;
    this.currentTextContent = "";

    streamingManager.addPart(this.messageId, partIndex, {
      type: "text",
      status: "streaming",
    });
  }

  /**
   * Finalize the bridge (complete all parts)
   */
  async finalize(): Promise<void> {
    await this.completeCurrentTextPart();
  }
}
```

### Phase 3: Extension Table Schema

**Add to**: `packages/db/src/schema.ts`

```typescript
export const extensions = sqliteTable("extensions", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  code: text("code").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).default(true),
  created_by: text("created_by").notNull(), // "user" | "agent"
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at"),
  version: integer("version").default(1),
});
```

### Phase 3: create_extension Tool

**File**: `packages/app/src/pi/tools/create-extension.ts`

```typescript
/**
 * Create Extension Tool
 *
 * Allows the agent to create new Pi extensions at runtime,
 * enabling malleable software that can enhance itself.
 */

import { Type } from "@sinclair/typebox";
import type { ToolDefinition } from "@mariozechner/pi-coding-agent";
import { getDb } from "@/db/instance";
import { extensions } from "@/db/schema";
import { createId } from "@/lib/utils";

const EXTENSIONS_DIR = `${process.env.HOME}/.remy/extensions`;

// Dangerous patterns that should not be in extension code
const DANGEROUS_PATTERNS = [
  /process\.exit/,
  /require\s*\(\s*['"]child_process['"]\s*\)/,
  /eval\s*\(/,
  /Function\s*\(/,
  /fs\.(rm|unlink|rmdir)Sync/,
  /execSync/,
];

export const createExtensionTool: ToolDefinition = {
  name: "create_extension",
  description: `Create a new Pi extension to add capabilities to yourself.

Extensions can register:
- Tools: New capabilities you can use
- Commands: Slash commands for users
- Event handlers: React to your own actions

Write valid TypeScript that exports a default function receiving ExtensionAPI.

Example:
\`\`\`typescript
import { Type } from "@sinclair/typebox";

export default function(pi) {
  pi.registerTool({
    name: "my_tool",
    description: "Does something useful",
    parameters: Type.Object({
      input: Type.String(),
    }),
    async execute(id, params, signal, onUpdate, ctx) {
      return { content: [{ type: "text", text: "Result" }] };
    }
  });
}
\`\`\``,

  parameters: Type.Object({
    name: Type.String({
      description: "Extension name (alphanumeric, dashes, underscores only)"
    }),
    description: Type.String({
      description: "What the extension does"
    }),
    code: Type.String({
      description: "TypeScript extension code"
    }),
  }),

  async execute(id, params, signal, onUpdate, ctx) {
    const { name, description, code } = params as {
      name: string;
      description: string;
      code: string;
    };

    // Validate name format
    if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
      return {
        content: [{
          type: "text",
          text: "Invalid extension name. Use only alphanumeric characters, dashes, and underscores."
        }],
        isError: true,
      };
    }

    // Check for dangerous patterns
    for (const pattern of DANGEROUS_PATTERNS) {
      if (pattern.test(code)) {
        return {
          content: [{
            type: "text",
            text: `Extension code contains potentially dangerous pattern: ${pattern.toString()}`
          }],
          isError: true,
        };
      }
    }

    // Basic syntax validation
    try {
      // Try to parse as a module (basic check)
      new Function(`"use strict"; return (${code})`);
    } catch (e) {
      // If that fails, try as statement
      try {
        new Function(`"use strict"; ${code}`);
      } catch (e2) {
        return {
          content: [{
            type: "text",
            text: `Syntax error in extension code: ${e2 instanceof Error ? e2.message : String(e2)}`
          }],
          isError: true,
        };
      }
    }

    try {
      // Ensure extensions directory exists
      await Bun.write(`${EXTENSIONS_DIR}/.gitkeep`, "");

      // Write extension file
      const extPath = `${EXTENSIONS_DIR}/${name}.ts`;
      await Bun.write(extPath, code);

      // Store in database for versioning and UI
      const db = getDb();
      await db.insert(extensions).values({
        id: createId(),
        name,
        description,
        code,
        enabled: true,
        created_by: "agent",
        created_at: new Date().toISOString(),
        version: 1,
      }).onConflictDoUpdate({
        target: extensions.name,
        set: {
          code,
          description,
          updated_at: new Date().toISOString(),
          version: db.raw(`version + 1`),
        },
      });

      // Notify about success
      onUpdate?.({
        content: [{ type: "text", text: `Extension "${name}" saved to ${extPath}` }],
      });

      return {
        content: [{
          type: "text",
          text: `Extension "${name}" created successfully!

Description: ${description}

The extension has been saved and will be loaded on next agent start.
To use it immediately, the session needs to be restarted.

File: ${extPath}`
        }],
        details: { name, description, path: extPath },
      };
    } catch (error) {
      return {
        content: [{
          type: "text",
          text: `Failed to create extension: ${error instanceof Error ? error.message : String(error)}`
        }],
        isError: true,
      };
    }
  },
};
```

---

## Code to Remove

### Phase 2 Removals (After Pi is Primary)

#### Files to Delete

```bash
# Harness implementations (replaced by Pi)
packages/app/src/agent/harness/vercel.ts
packages/app/src/agent/harness/claude-code.ts
packages/app/src/agent/harness/utils/schema.ts

# Model factory (Pi handles this)
packages/app/src/agent/model-factory.ts
```

#### Files to Modify

**`packages/app/src/agent/index.ts`**:
- Remove `runAgentWithStreaming()` function
- Remove `convertToModelMessages()` function
- Rename `runAgentWithHarness()` to `runAgent()`
- Remove harness factory usage, use Pi directly

**`packages/app/src/agent/title-generator.ts`**:
- Remove `generateWithVercel()` function
- Remove `generateWithClaudeCode()` function
- Implement single `generateThreadTitle()` using Pi

**`packages/app/src/agent/plan-generator.ts`**:
- Remove Vercel AI SDK implementation
- Remove Claude Code SDK implementation
- Implement single `generatePlan()` using Pi

**`packages/app/src/agent/worker-tools.ts`**:
- Change return type from `Record<string, Tool>` to `ToolDefinition[]`
- Use TypeBox instead of Zod/JSON Schema

**`packages/app/src/agent/plan-tracker.ts`**:
- Convert from AI SDK Tool to Pi ToolDefinition

**`packages/app/src/agent/thread-control.ts`**:
- Convert from AI SDK Tool to Pi ToolDefinition

**`packages/app/src/routes/api/threads/$threadId.run.ts`**:
- Remove `HarnessType` import
- Remove `AGENT_HARNESS` environment variable usage
- Call `runAgent()` directly

**`packages/app/src/scheduler/executor.ts`**:
- Same changes as thread run endpoint

### Dependencies to Remove

**`packages/app/package.json`**:

```diff
  "dependencies": {
-   "@ai-sdk/anthropic": "3.0.13",
-   "@anthropic-ai/claude-agent-sdk": "0.2.12",
+   "@mariozechner/pi-ai": "^x.x.x",
+   "@mariozechner/pi-coding-agent": "^x.x.x",
+   "@sinclair/typebox": "^x.x.x",
    "ai": "6.0.34",  // Keep for now, may still use utilities
    ...
  }
```

### Environment Variables to Remove

```bash
# No longer needed after Phase 2
AGENT_HARNESS          # Pi is the only runtime
CLAUDE_CODE_EXECUTABLE # Pi handles Claude integration
```

### Environment Variables to Add

```bash
# Pi configuration
PI_EXTENSIONS_DIR=~/.remy/extensions
PI_DEFAULT_PROVIDER=anthropic
PI_DEFAULT_MODEL=claude-sonnet-4-20250514

# Optional: API keys for additional providers
OPENAI_API_KEY=...
GOOGLE_API_KEY=...
```

---

## Testing Strategy

### Phase 1 Tests

```typescript
// packages/app/src/agent/harness/__tests__/pi.test.ts
import { describe, test, expect } from "bun:test";
import { PiHarness } from "../pi";

describe("PiHarness", () => {
  test("initializes without error", () => {
    const harness = new PiHarness();
    expect(harness.getCapabilities().streaming).toBe(true);
  });

  test("converts tools to Pi format", async () => {
    const harness = new PiHarness();
    const tools = {
      test_tool: {
        name: "test_tool",
        description: "A test tool",
        parameters: { type: "object", properties: { input: { type: "string" } } },
        execute: async (args) => ({ result: args.input }),
      },
    };
    // Test conversion logic
  });

  test("translates Pi events to AgentEvents", () => {
    const harness = new PiHarness();
    // Test event translation
  });
});
```

### Integration Tests

```typescript
// packages/app/src/agent/__tests__/pi-integration.test.ts
import { describe, test, expect } from "bun:test";

describe("Pi Integration", () => {
  test("runs agent with worker tools", async () => {
    // 1. Set up mock worker
    // 2. Create thread
    // 3. Run agent with Pi
    // 4. Verify tool calls routed to worker
    // 5. Verify results persisted to Zero
  });

  test("streams text to SSE", async () => {
    // 1. Start agent run
    // 2. Connect to SSE endpoint
    // 3. Verify text deltas received
  });

  test("handles tool approval flow", async () => {
    // 1. Configure tool requiring approval
    // 2. Run agent
    // 3. Verify thread enters waiting state
    // 4. Approve tool
    // 5. Verify execution continues
  });
});
```

### Feature Parity Checklist

Before removing old harnesses, verify:

- [ ] Text streaming works identically
- [ ] Reasoning/thinking blocks display correctly
- [ ] Tool calls execute on workers
- [ ] Tool results return to agent
- [ ] Permission checks work
- [ ] Approval flow works
- [ ] Thread titles generate
- [ ] Plans generate
- [ ] Scheduled runs work
- [ ] Zero persists all state
- [ ] SSE delivers all updates
- [ ] Error handling works

---

## Rollback Plan

### Phase 1 Rollback

If Pi harness has issues:

1. Set `AGENT_HARNESS=claude-code` (or `vercel`)
2. Pi code remains but is unused
3. No data migration needed

### Phase 2 Rollback

If deep integration has issues:

1. Keep backup of removed files in a branch
2. Revert `agent/index.ts` to harness-based version
3. Restore harness files
4. Re-add removed dependencies

### Data Compatibility

The migration does not change:
- Database schema (except adding `extensions` table)
- Zero sync protocol
- Message/part structure

All existing data remains compatible.

---

## Execution Checklist

### Pre-Migration

- [ ] Backup database
- [ ] Document current `AGENT_HARNESS` setting
- [ ] Verify all tests pass
- [ ] Create migration branch

### Phase 1

- [ ] Install Pi packages
- [ ] Create `PiHarness` class
- [ ] Update harness factory
- [ ] Update `HarnessType`
- [ ] Test with `AGENT_HARNESS=pi`
- [ ] Verify feature parity
- [ ] Merge to main

### Phase 2

- [ ] Create `ZeroSessionManager`
- [ ] Create `ZeroEventBridge`
- [ ] Create `WorkerToolAdapter`
- [ ] Update `runAgentWithHarness` → `runAgent`
- [ ] Update title generator
- [ ] Update plan generator
- [ ] Remove old harness files
- [ ] Remove deprecated dependencies
- [ ] Update all tests
- [ ] Merge to main

### Phase 3

- [ ] Add `extensions` table migration
- [ ] Create extension API routes
- [ ] Create `create_extension` tool
- [ ] Add extension management UI
- [ ] Test agent self-modification
- [ ] Merge to main

### Phase 4

- [ ] Add provider selection UI
- [ ] Implement conversation branching
- [ ] Clean up remaining deprecated code
- [ ] Update documentation
- [ ] Final testing
- [ ] Merge to main

---

## Appendix: Pi Event Types

Reference for event translation:

```typescript
// Pi Session Events
type PiEvent =
  | { type: "message_update"; assistantMessageEvent: AssistantMessageEvent }
  | { type: "tool_execution_start"; id: string; name: string; arguments: any }
  | { type: "tool_execution_complete"; id: string; name: string; result: ToolResult }
  | { type: "turn_start" }
  | { type: "turn_end" }
  | { type: "session_start"; sessionId: string }
  | { type: "error"; error: Error };

type AssistantMessageEvent =
  | { type: "text_delta"; text: string }
  | { type: "thinking_delta"; thinking: string }
  | { type: "text_done"; text: string }
  | { type: "thinking_done"; thinking: string };

// Map to Remy AgentEvent
type AgentEvent =
  | { type: "text"; content: string; timestamp: Date }
  | { type: "reasoning"; content: string; timestamp: Date }
  | { type: "tool_call"; toolCallId: string; toolName: string; arguments: any; timestamp: Date }
  | { type: "tool_result"; toolCallId: string; toolName: string; result?: any; error?: string; timestamp: Date }
  | { type: "done"; reason: "stop" | "max_steps" | "error"; timestamp: Date }
  | { type: "error"; error: string; timestamp: Date };
```

---

## Appendix: Zero Schema Sync

After adding `extensions` table, regenerate Zero schema:

```bash
cd packages/app
bun run zero:generate
```

This updates `packages/app/src/store/zero-schema.ts` with the new table.
