# Worker-App Integration Design

**Document Type:** Technical Design  
**Status:** Draft  
**Date:** January 14, 2026  

---

## Scope

**In Scope:**
- Worker API routes (register, heartbeat, poll-tasks, submit-result)
- Worker registry and lifecycle management
- Tool executor for dispatching to workers
- Full agent runner with streaming
- Settings UI showing real worker tools

**Out of Scope:**
- Approval flow (human-in-the-loop) - separate phase
- OAuth authentication - keep API key auth for now

---

## Overview

This document describes the design for integrating workers directly with `packages/app`, eliminating the need for `packages/hub` and `packages/web`. After this migration, the architecture simplifies to:

```
┌─────────────────────────────────────────────────────────────────┐
│                    packages/app (TanStack Start)                 │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐ │
│  │ React UI     │  │ Worker API   │  │ AI Agent             │ │
│  │ (Zero Sync)  │  │ Routes       │  │ (AI SDK)             │ │
│  └──────────────┘  └──────────────┘  └───────────────────────┘ │
│                           │                                     │
│                           ▼                                     │
│                     PostgreSQL                                  │
└─────────────────────────────────────────────────────────────────┘
                            ▲
                            │ HTTP (register, heartbeat, poll, submit)
                            │
┌───────────────────────────┴─────────────────────────────────────┐
│                    packages/worker (unchanged)                   │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐ │
│  │ Plugin       │  │ Hub          │  │ Tool                  │ │
│  │ Registry     │  │ Connection   │  │ Executor              │ │
│  └──────────────┘  └──────────────┘  └───────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

**Key principle:** Workers require no code changes. They just point `REMY_HUB_URL` at the app instead of the hub.

---

## Goals

1. **Deprecate hub and web** - Single app serves UI and worker API
2. **No worker changes** - Same HTTP protocol, just different URL
3. **No hub/web imports** - All code from `@remy/core`, `@remy/tools`, or implemented in `packages/app`
4. **Maintain simplicity** - HTTP polling design (no WebSocket/SSE complexity)
5. **Zero Sync for UI** - Database changes automatically sync to UI via Zero (no extra work needed)

---

## Current Architecture (Hub-Based)

```
Worker ──HTTP──► Hub ──Zero Sync──► Web/App
                 │
                 └── AI Agent (streamText)
                 └── Worker Registry
                 └── Tool Executor
```

### Worker Protocol (HTTP)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/workers/register` | POST | Worker sends tools, capabilities, platform |
| `/api/workers/:id/heartbeat` | POST | Worker pings every 30s |
| `/api/workers/:id/poll-tasks` | GET | Worker long-polls for pending tool calls |
| `/api/workers/:id/submit-result` | POST | Worker returns tool execution result |

### Data Flow

1. Worker registers with hub, sends list of tools
2. Hub stores worker in `workers` table
3. Agent runs, creates `message_parts` with `type='tool_call'`, `status='pending'`
4. Worker polls `poll-tasks`, claims pending parts
5. Worker executes tool, submits result
6. Hub updates `message_parts` with result
7. Agent continues with tool result

---

## Target Architecture (App-Based)

```
Worker ──HTTP──► App ──────► PostgreSQL
                 │                │
                 └── AI Agent     └── Zero Sync ──► React UI
                 └── Worker Registry
                 └── Tool Executor
```

The app becomes the hub. Same protocol, same database, just consolidated.

---

## Implementation Plan

### Phase 1: Database & Registry Layer

Create the foundational database access and worker management code.

#### 1.1 Database Instance (`packages/app/src/db/instance.ts`)

Singleton pattern for Drizzle database connection.

```typescript
// packages/app/src/db/instance.ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

let db: ReturnType<typeof drizzle> | null = null;

export function getDb() {
  if (!db) {
    const client = postgres(process.env.DATABASE_URL!);
    db = drizzle(client);
  }
  return db;
}

export function initDb(connection: ReturnType<typeof drizzle>) {
  db = connection;
}
```

**Source:** Adapt from `packages/hub/src/db/instance.ts`

#### 1.2 Message Parts Queries (`packages/app/src/db/queries/message-parts.ts`)

Database operations for tool call message parts.

**Key functions:**

| Function | Purpose |
|----------|---------|
| `createPart(input)` | Insert new message part |
| `updatePart(id, input)` | Update part fields |
| `getMessageParts(messageId)` | Get all parts for a message |
| `getPendingToolCalls(limit?)` | Get pending tool_call parts |
| `claimToolCall(partId, workerId)` | Claim part for worker execution |
| `completeToolCall(partId, result)` | Mark part completed with result |
| `failToolCall(partId, error)` | Mark part failed with error |

**Source:** Copy from `packages/hub/src/db/queries/message-parts.ts`

**Changes needed:**
- Import `getDb` from app's instance
- Use Drizzle schema from app's store

#### 1.3 Message Queries (`packages/app/src/db/queries/messages.ts`)

Database operations for messages.

**Key functions:**

| Function | Purpose |
|----------|---------|
| `createMessage(input)` | Insert new message |
| `updateMessage(id, input)` | Update message fields |
| `getMessage(id)` | Get message by ID |
| `getThreadMessages(threadId)` | Get all messages in a thread with parts |

**Source:** Copy from `packages/hub/src/db/queries/messages.ts`

#### 1.4 Thread Queries (`packages/app/src/db/queries/threads.ts`)

Database operations for threads.

**Key functions:**

| Function | Purpose |
|----------|---------|
| `getThread(id)` | Get thread by ID |
| `updateThread(id, input)` | Update thread fields |

**Source:** Copy from `packages/hub/src/db/queries/threads.ts`

#### 1.5 Worker Registry (`packages/app/src/registry/workers.ts`)

Worker lifecycle management.

**Key functions:**

| Function | Purpose |
|----------|---------|
| `registerWorker(event, secretHash)` | Create/update worker record |
| `validateWorkerSecret(workerId, secret)` | Timing-safe secret validation |
| `updateHeartbeat(workerId)` | Update last_heartbeat timestamp |
| `getOnlineWorkers()` | List workers with status='online' |
| `getWorkerByTool(toolName)` | Find worker that provides a tool |
| `checkWorkerTimeouts(timeoutMs?)` | Mark stale workers offline |

**Source:** Copy from `packages/hub/src/registry/workers.ts`

**Changes needed:**
- Import `getDb` from app's instance
- Import types from `@remy/core` (already done in hub)

#### 1.6 Auth Utilities (`packages/app/src/lib/auth.ts`)

Authentication helpers for worker API.

**Key functions:**

| Function | Purpose |
|----------|---------|
| `hashSecret(secret)` | SHA-256 hash of worker secret |
| `validateBearerToken(header)` | Parse `Bearer worker:id:secret` |
| `timingSafeEqual(a, b)` | Constant-time string comparison |

**Source:** Adapt from `packages/hub/src/auth.ts`

**Changes needed:**
- Use Web Crypto API instead of `Bun.CryptoHasher` for portability
- Keep same token format for worker compatibility

```typescript
// packages/app/src/lib/auth.ts
export async function hashSecret(secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(secret);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function validateBearerToken(
  header: string | null
): { workerId: string; secret: string } | null {
  if (!header?.startsWith("Bearer worker:")) return null;
  const parts = header.slice("Bearer worker:".length).split(":");
  if (parts.length !== 2) return null;
  return { workerId: parts[0], secret: parts[1] };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
```

---

### Phase 2: Worker API Routes

Add HTTP endpoints that workers connect to.

#### 2.1 Register Endpoint (`packages/app/src/routes/api/workers/register.ts`)

```typescript
// POST /api/workers/register
import { createFileRoute } from "@tanstack/react-router";
import { registerWorker } from "~/registry/workers";
import { hashSecret } from "~/lib/auth";
import type { WorkerRegisterEvent } from "@remy/core/protocol";

export const Route = createFileRoute("/api/workers/register")({
  ssr: false,
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as WorkerRegisterEvent;
        
        // Hash the secret for storage
        const secretHash = await hashSecret(body.secretHash || body.workerId);
        
        // Register or update worker
        const worker = await registerWorker(body, secretHash);
        
        return Response.json({ success: true, worker });
      },
    },
  },
});
```

#### 2.2 Heartbeat Endpoint (`packages/app/src/routes/api/workers/[id]/heartbeat.ts`)

```typescript
// POST /api/workers/:id/heartbeat
import { createFileRoute } from "@tanstack/react-router";
import { updateHeartbeat, validateWorkerSecret } from "~/registry/workers";
import { validateBearerToken } from "~/lib/auth";

export const Route = createFileRoute("/api/workers/$id/heartbeat")({
  ssr: false,
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { id } = params;
        
        // Authenticate
        const auth = validateBearerToken(request.headers.get("Authorization"));
        if (!auth || auth.workerId !== id) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        
        const valid = await validateWorkerSecret(id, auth.secret);
        if (!valid) {
          return Response.json({ error: "Invalid secret" }, { status: 401 });
        }
        
        await updateHeartbeat(id);
        return Response.json({ success: true });
      },
    },
  },
});
```

#### 2.3 Poll Tasks Endpoint (`packages/app/src/routes/api/workers/[id]/poll-tasks.ts`)

```typescript
// GET /api/workers/:id/poll-tasks
import { createFileRoute } from "@tanstack/react-router";
import { validateWorkerSecret } from "~/registry/workers";
import { validateBearerToken } from "~/lib/auth";
import { getPendingToolCalls, claimToolCall } from "~/db/queries/message-parts";

const POLL_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 1_000;

export const Route = createFileRoute("/api/workers/$id/poll-tasks")({
  ssr: false,
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { id } = params;
        
        // Authenticate
        const auth = validateBearerToken(request.headers.get("Authorization"));
        if (!auth || auth.workerId !== id) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        
        const valid = await validateWorkerSecret(id, auth.secret);
        if (!valid) {
          return Response.json({ error: "Invalid secret" }, { status: 401 });
        }
        
        // Long-poll for tasks
        const startTime = Date.now();
        while (Date.now() - startTime < POLL_TIMEOUT_MS) {
          const pendingParts = await getPendingToolCalls(10);
          const tasks = [];
          
          for (const part of pendingParts) {
            const claimed = await claimToolCall(part.id, id);
            if (claimed) {
              tasks.push({
                partId: part.id,
                callId: part.toolCallId,
                tool: part.toolName,
                arguments: part.toolArguments,
              });
            }
          }
          
          if (tasks.length > 0) {
            return Response.json({ tasks });
          }
          
          await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        }
        
        return Response.json({ tasks: [] });
      },
    },
  },
});
```

#### 2.4 Submit Result Endpoint (`packages/app/src/routes/api/workers/[id]/submit-result.ts`)

```typescript
// POST /api/workers/:id/submit-result
import { createFileRoute } from "@tanstack/react-router";
import { validateWorkerSecret } from "~/registry/workers";
import { validateBearerToken } from "~/lib/auth";
import { completeToolCall, failToolCall } from "~/db/queries/message-parts";

export const Route = createFileRoute("/api/workers/$id/submit-result")({
  ssr: false,
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { id } = params;
        
        // Authenticate
        const auth = validateBearerToken(request.headers.get("Authorization"));
        if (!auth || auth.workerId !== id) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        
        const valid = await validateWorkerSecret(id, auth.secret);
        if (!valid) {
          return Response.json({ error: "Invalid secret" }, { status: 401 });
        }
        
        const body = await request.json();
        const { partId, result, error } = body;
        
        if (error) {
          await failToolCall(partId, error);
        } else {
          await completeToolCall(partId, result);
        }
        
        return Response.json({ ok: true });
      },
    },
  },
});
```

---

### Phase 3: Tool Executor

Enable the app to dispatch tool calls to workers.

#### 3.1 Tool Execution Context (`packages/app/src/mcp/executor.ts`)

Manages context for tool execution within an agent run.

```typescript
// packages/app/src/mcp/executor.ts
import { generateId } from "@remy/core/utils/id";
import type { ToolResultEvent } from "@remy/core/protocol";
import { getDb } from "~/db/instance";
import { createPart } from "~/db/queries/message-parts";
import { messageParts } from "~/store/schema";
import { eq } from "drizzle-orm";

interface ToolExecutionContext {
  messageId: string;
  threadId: string;
  nextPartIndex: number;
}

let currentContext: ToolExecutionContext | null = null;

export function setToolExecutionContext(ctx: ToolExecutionContext) {
  currentContext = ctx;
}

export function getToolExecutionContext() {
  return currentContext;
}

export function clearToolExecutionContext() {
  currentContext = null;
}

export function getNextPartIndex(): number {
  if (!currentContext) return 0;
  return currentContext.nextPartIndex++;
}

export async function executeOnWorker(
  workerId: string,
  toolName: string,
  args: unknown,
  timeoutMs = 30000
): Promise<ToolResultEvent> {
  const context = currentContext;
  if (!context) {
    return {
      type: "tool.result",
      callId: generateId("tc_"),
      error: { message: "No execution context" },
    };
  }

  const partId = generateId("part_");
  const callId = generateId("tc_");
  const partIndex = getNextPartIndex();

  // Create pending tool call in database
  await createPart({
    id: partId,
    messageId: context.messageId,
    partIndex,
    type: "tool_call",
    status: "pending",
    toolCallId: callId,
    toolName,
    toolArguments: args,
    workerId,
  });

  // Poll until completed or timeout
  const db = getDb();
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    const [part] = await db
      .select()
      .from(messageParts)
      .where(eq(messageParts.id, partId));

    if (part?.status === "completed") {
      return { type: "tool.result", callId, result: part.toolResult };
    }
    if (part?.status === "error") {
      return { type: "tool.result", callId, error: part.toolError as any };
    }

    await new Promise((r) => setTimeout(r, 100));
  }

  return { type: "tool.result", callId, error: { message: "Timeout" } };
}
```

---

### Phase 4: Worker Tools for AI SDK

Convert worker tool definitions to AI SDK tools.

#### 4.1 Worker Tools Factory (`packages/app/src/agent/worker-tools.ts`)

```typescript
// packages/app/src/agent/worker-tools.ts
import { tool, type Tool } from "ai";
import { z } from "zod";
import type { ToolDefinition } from "@remy/core";
import { getOnlineWorkers } from "~/registry/workers";
import { executeOnWorker } from "~/mcp/executor";

// Maps tool name -> worker ID
const toolToWorkerMap = new Map<string, string>();

export function getWorkerForTool(toolName: string): string | undefined {
  return toolToWorkerMap.get(toolName);
}

export async function createWorkerTools(): Promise<Record<string, Tool>> {
  const tools: Record<string, Tool> = {};
  const workers = await getOnlineWorkers();

  toolToWorkerMap.clear();

  for (const worker of workers) {
    const workerTools = (worker.tools as ToolDefinition[]) || [];

    for (const workerTool of workerTools) {
      const toolName = workerTool.name;

      // Skip if already provided by another worker
      if (tools[toolName]) continue;

      toolToWorkerMap.set(toolName, worker.id);

      tools[toolName] = tool({
        description: workerTool.description || toolName,
        parameters: jsonSchemaToZod(workerTool.inputSchema || {}),
        execute: async (args) => {
          const result = await executeOnWorker(worker.id, toolName, args);
          if (result.error) {
            throw new Error(result.error.message);
          }
          return result.result;
        },
      });
    }
  }

  return tools;
}

// Convert JSON Schema to Zod schema for AI SDK
function jsonSchemaToZod(schema: Record<string, unknown>): z.ZodTypeAny {
  if (!schema || typeof schema !== "object") {
    return z.object({});
  }

  const type = schema.type as string;

  switch (type) {
    case "string":
      return z.string();
    case "number":
    case "integer":
      return z.number();
    case "boolean":
      return z.boolean();
    case "array":
      const items = schema.items as Record<string, unknown>;
      return z.array(jsonSchemaToZod(items || {}));
    case "object":
    default:
      const properties = (schema.properties || {}) as Record<string, unknown>;
      const required = (schema.required || []) as string[];

      const shape: Record<string, z.ZodTypeAny> = {};
      for (const [key, value] of Object.entries(properties)) {
        let fieldSchema = jsonSchemaToZod(value as Record<string, unknown>);
        if (!required.includes(key)) {
          fieldSchema = fieldSchema.optional();
        }
        shape[key] = fieldSchema;
      }

      return z.object(shape);
  }
}
```

---

### Phase 5: Agent Runner

Port the full agent runner from hub to app, enabling conversation turns with tool execution and streaming.

#### 5.1 Streaming Manager (`packages/app/src/streaming/manager.ts`)

Manages real-time streaming state for assistant messages.

```typescript
// packages/app/src/streaming/manager.ts

interface PartState {
  info: PartInfo;
  content: string;
  complete: boolean;
}

interface StreamState {
  parts: Map<number, PartState>;
  complete: boolean;
  error?: string;
}

interface StreamSubscriber {
  sendPart(index: number, part: PartInfo): Promise<void>;
  sendDelta(index: number, delta: string): Promise<void>;
  sendPartDone(index: number): Promise<void>;
  sendComplete(): Promise<void>;
  sendError(message: string): Promise<void>;
}

class StreamingManager {
  private streams = new Map<string, StreamState>();
  private subscribers = new Map<string, Set<StreamSubscriber>>();

  startStream(messageId: string): void;
  addPart(messageId: string, index: number, part: PartInfo): void;
  pushDelta(messageId: string, partIndex: number, delta: string): void;
  completePart(messageId: string, partIndex: number): void;
  completeStream(messageId: string): void;
  errorStream(messageId: string, error: string): void;
  subscribe(messageId: string, subscriber: StreamSubscriber): CatchupData;
  cleanup(messageId: string, delayMs?: number): void;
}

export const streamingManager = new StreamingManager();
```

**Source:** Copy from `packages/hub/src/streaming/manager.ts`

#### 5.2 Model Factory (`packages/app/src/agent/model-factory.ts`)

Creates AI SDK language model instances.

```typescript
// packages/app/src/agent/model-factory.ts
import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

interface ModelConfig {
  provider: "anthropic";
  modelId: string;
  apiKey?: string;
}

export function createModel(config: ModelConfig): LanguageModel {
  const anthropic = createAnthropic({
    apiKey: config.apiKey || process.env.ANTHROPIC_API_KEY,
  });
  return anthropic(config.modelId);
}

export function getDefaultModelConfig(): ModelConfig {
  return {
    provider: "anthropic",
    modelId: process.env.MODEL_ID || "claude-sonnet-4-20250514",
    apiKey: process.env.ANTHROPIC_API_KEY,
  };
}
```

#### 5.3 Agent Runner (`packages/app/src/agent/index.ts`)

Main agent execution with streaming and tool support.

```typescript
// packages/app/src/agent/index.ts
import { streamText, type Tool } from "ai";
import type { ModelMessage } from "ai";
import { createModel, getDefaultModelConfig } from "./model-factory";
import { createWorkerTools } from "./worker-tools";
import { streamingManager } from "~/streaming/manager";
import {
  setToolExecutionContext,
  clearToolExecutionContext,
} from "~/mcp/executor";
import {
  createMessage,
  updateMessage,
  getThreadMessages,
} from "~/db/queries/messages";
import { createPart, updatePart } from "~/db/queries/message-parts";

interface AgentConfig {
  maxSteps?: number;
  systemPrompt?: string;
}

const DEFAULT_SYSTEM_PROMPT = `You are a helpful AI assistant with access to tools.
When using tools, explain what you're doing and why.
Be concise but thorough in your responses.`;

export function createAgent(config: AgentConfig = {}) {
  return {
    maxSteps: config.maxSteps ?? 20,
    systemPrompt: config.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    model: createModel(getDefaultModelConfig()),
  };
}

export async function runAgentWithStreaming(
  threadId: string,
  assistantMessageId: string,
  agentConfig: ReturnType<typeof createAgent>,
  workerTools: Record<string, Tool>
): Promise<void> {
  // Initialize streaming
  streamingManager.startStream(assistantMessageId);

  // Create initial text part
  const textPart = await createPart({
    messageId: assistantMessageId,
    partIndex: 0,
    type: "text",
    status: "streaming",
    content: "",
  });

  streamingManager.addPart(assistantMessageId, 0, {
    type: "text",
    status: "streaming",
  });

  // Set execution context for tool calls
  setToolExecutionContext({
    messageId: assistantMessageId,
    threadId,
    nextPartIndex: 1, // 0 is text
  });

  try {
    // Get conversation history
    const messages = await getThreadMessages(threadId);
    const modelMessages = convertToModelMessages(messages);

    // Run agent
    const result = streamText({
      model: agentConfig.model,
      system: agentConfig.systemPrompt,
      messages: modelMessages,
      tools: workerTools,
      maxSteps: agentConfig.maxSteps,
      onStepFinish: async ({ toolCalls, toolResults }) => {
        // Tool results are persisted by executor
        // Notify streaming manager of tool result parts
        for (const tr of toolResults || []) {
          const partIndex = getNextPartIndex();
          streamingManager.addPart(assistantMessageId, partIndex, {
            type: "tool_result",
            toolCallId: tr.toolCallId,
            status: "completed",
          });
          streamingManager.completePart(assistantMessageId, partIndex);
        }
      },
    });

    // Stream text deltas
    let textContent = "";
    for await (const chunk of result.textStream) {
      textContent += chunk;
      streamingManager.pushDelta(assistantMessageId, 0, chunk);
    }

    // Wait for all steps (including tool execution)
    await result.steps;

    // Finalize
    await updatePart(textPart.id, {
      content: textContent,
      status: "completed",
    });
    streamingManager.completePart(assistantMessageId, 0);

    await updateMessage(assistantMessageId, { status: "completed" });
    streamingManager.completeStream(assistantMessageId);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    streamingManager.errorStream(assistantMessageId, errorMessage);
    await updateMessage(assistantMessageId, { status: "error" });
  } finally {
    clearToolExecutionContext();
    streamingManager.cleanup(assistantMessageId, 60_000);
  }
}

function convertToModelMessages(messages: MessageWithParts[]): ModelMessage[] {
  // Convert database messages to AI SDK format
  // Handle text parts, tool_call parts, and tool_result parts
  // ... implementation
}
```

**Source:** Adapt from `packages/hub/src/agent/index.ts`

#### 5.4 Thread Run Endpoint (`packages/app/src/routes/api/threads/[threadId]/run.ts`)

```typescript
// POST /api/threads/:threadId/run
import { createFileRoute } from "@tanstack/react-router";
import { createAgent, runAgentWithStreaming } from "~/agent";
import { createWorkerTools } from "~/agent/worker-tools";
import { createMessage } from "~/db/queries/messages";

export const Route = createFileRoute("/api/threads/$threadId/run")({
  ssr: false,
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { threadId } = params;
        const body = await request.json();
        const { assistantMessageId } = body;

        // Get worker tools
        const workerTools = await createWorkerTools();

        // Create agent config
        const agentConfig = createAgent();

        // Run agent in background (non-blocking)
        runAgentWithStreaming(
          threadId,
          assistantMessageId,
          agentConfig,
          workerTools
        ).catch((err) => {
          console.error("[agent] Run failed:", err);
        });

        return Response.json({ ok: true });
      },
    },
  },
});
```

#### 5.5 Message Stream Endpoint (`packages/app/src/routes/api/messages/[messageId]/stream.ts`)

```typescript
// GET /api/messages/:messageId/stream
import { createFileRoute } from "@tanstack/react-router";
import { streamingManager } from "~/streaming/manager";
import { getMessage, getMessageParts } from "~/db/queries/messages";

export const Route = createFileRoute("/api/messages/$messageId/stream")({
  ssr: false,
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { messageId } = params;

        // Check if message is already complete
        const message = await getMessage(messageId);
        if (!message) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }

        if (message.status === "completed") {
          // Return all parts immediately as SSE
          const parts = await getMessageParts(messageId);
          return new Response(
            new ReadableStream({
              async start(controller) {
                const encoder = new TextEncoder();
                for (const part of parts) {
                  controller.enqueue(
                    encoder.encode(`event: part\ndata: ${JSON.stringify(part)}\n\n`)
                  );
                }
                controller.enqueue(encoder.encode(`event: complete\ndata: \n\n`));
                controller.close();
              },
            }),
            {
              headers: {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
                Connection: "keep-alive",
              },
            }
          );
        }

        // For streaming messages, subscribe to updates
        return new Response(
          new ReadableStream({
            start(controller) {
              const encoder = new TextEncoder();

              const subscriber = {
                sendPart: async (index, part) => {
                  controller.enqueue(
                    encoder.encode(`event: part\ndata: ${JSON.stringify({ index, ...part })}\n\n`)
                  );
                },
                sendDelta: async (index, delta) => {
                  controller.enqueue(
                    encoder.encode(`event: delta\ndata: ${JSON.stringify({ index, delta })}\n\n`)
                  );
                },
                sendPartDone: async (index) => {
                  controller.enqueue(
                    encoder.encode(`event: part_done\ndata: ${JSON.stringify({ index })}\n\n`)
                  );
                },
                sendComplete: async () => {
                  controller.enqueue(encoder.encode(`event: complete\ndata: \n\n`));
                  controller.close();
                },
                sendError: async (message) => {
                  controller.enqueue(
                    encoder.encode(`event: error\ndata: ${message}\n\n`)
                  );
                  controller.close();
                },
              };

              // Get catchup data and subscribe
              const catchup = streamingManager.subscribe(messageId, subscriber);

              // Send catchup
              for (const [index, partState] of catchup.parts) {
                subscriber.sendPart(index, partState.info);
                if (partState.content) {
                  subscriber.sendDelta(index, partState.content);
                }
                if (partState.complete) {
                  subscriber.sendPartDone(index);
                }
              }
            },
          }),
          {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
            },
          }
        );
      },
    },
  },
});
```

---

### Phase 6: Update Settings UI

Replace mock tools with real tools from workers.

#### 6.1 Update Settings Page (`packages/app/src/routes/settings/index.tsx`)

```typescript
// Replace mockTools with real data

// Before:
const mockTools: ToolWithAccessLevel[] = [
  { name: "fs_read", ... },
  // ... hardcoded
];

// After:
import { useQuery } from "@rocicorp/zero/react";
import { queries } from "~/store/zero-queries";

function SettingsPage() {
  const [workers] = useQuery(queries.workers.online());
  
  // Aggregate tools from all online workers
  const tools = useMemo(() => {
    const toolMap = new Map<string, ToolWithAccessLevel>();
    
    for (const worker of workers) {
      const workerTools = (worker.tools as ToolDefinition[]) || [];
      for (const tool of workerTools) {
        if (!toolMap.has(tool.name)) {
          toolMap.set(tool.name, {
            name: tool.name,
            description: tool.description || "",
            accessLevel: toolDefaults[tool.name] || "approval",
            annotations: tool.annotations || {},
          });
        }
      }
    }
    
    return Array.from(toolMap.values());
  }, [workers, toolDefaults]);
  
  // ... rest of component
}
```

---

### Phase 7: Worker Configuration

Workers just need to point at the app URL.

```bash
# Before (pointing to hub)
REMY_HUB_URL=http://localhost:7430

# After (pointing to app)
REMY_HUB_URL=http://localhost:3000
```

No code changes needed in `packages/worker`.

---

## File Structure

New files to create in `packages/app/src/`:

```
packages/app/src/
├── db/
│   ├── instance.ts              # Database singleton
│   └── queries/
│       ├── message-parts.ts     # Message part CRUD operations
│       ├── messages.ts          # Message CRUD operations
│       └── threads.ts           # Thread CRUD operations
├── registry/
│   └── workers.ts               # Worker lifecycle management
├── lib/
│   └── auth.ts                  # Authentication utilities
├── mcp/
│   └── executor.ts              # Tool execution flow
├── agent/
│   ├── index.ts                 # Agent runner (streamText)
│   ├── model-factory.ts         # AI model creation
│   └── worker-tools.ts          # AI SDK tool factory
├── streaming/
│   └── manager.ts               # Real-time streaming state
└── routes/api/
    ├── workers/
    │   ├── register.ts          # POST /api/workers/register
    │   └── [id]/
    │       ├── heartbeat.ts     # POST /api/workers/:id/heartbeat
    │       ├── poll-tasks.ts    # GET /api/workers/:id/poll-tasks
    │       └── submit-result.ts # POST /api/workers/:id/submit-result
    ├── threads/
    │   └── [threadId]/
    │       └── run.ts           # POST /api/threads/:threadId/run
    └── messages/
        └── [messageId]/
            └── stream.ts        # GET /api/messages/:messageId/stream (SSE)
```

---

## Dependencies

### From `@remy/core`

```typescript
// Types
import type {
  Worker,
  WorkerStatus,
  WorkerPlatform,
  ToolDefinition,
  ToolResult,
  ToolError,
} from "@remy/core";

// Protocol
import type {
  WorkerRegisterEvent,
  ToolResultEvent,
  ToolCallCommand,
} from "@remy/core/protocol";

// Utilities
import { generateId } from "@remy/core/utils/id";
```

### From `@remy/tools`

Tool implementations remain in `@remy/tools` package. Workers load them via plugin config.

```typescript
// Workers use these - app doesn't import directly
import { FsPlugin, ShellPlugin, ObsidianPlugin } from "@remy/tools";
```

### New Dependencies for `packages/app`

```json
{
  "dependencies": {
    "ai": "^4.x",              // AI SDK for streamText
    "@ai-sdk/anthropic": "^1.x" // Anthropic provider
  }
}
```

---

## Migration Checklist

- [ ] **Phase 1: Database & Registry**
  - [ ] Create `db/instance.ts`
  - [ ] Create `db/queries/message-parts.ts`
  - [ ] Create `db/queries/messages.ts`
  - [ ] Create `db/queries/threads.ts`
  - [ ] Create `registry/workers.ts`
  - [ ] Create `lib/auth.ts`

- [ ] **Phase 2: Worker API Routes**
  - [ ] Create `routes/api/workers/register.ts`
  - [ ] Create `routes/api/workers/$id/heartbeat.ts`
  - [ ] Create `routes/api/workers/$id/poll-tasks.ts`
  - [ ] Create `routes/api/workers/$id/submit-result.ts`

- [ ] **Phase 3: Tool Executor**
  - [ ] Create `mcp/executor.ts`

- [ ] **Phase 4: Worker Tools**
  - [ ] Create `agent/worker-tools.ts`

- [ ] **Phase 5: Agent Runner**
  - [ ] Create `streaming/manager.ts`
  - [ ] Create `agent/model-factory.ts`
  - [ ] Create `agent/index.ts`
  - [ ] Create `routes/api/threads/$threadId/run.ts`
  - [ ] Create `routes/api/messages/$messageId/stream.ts`

- [ ] **Phase 6: Update UI**
  - [ ] Update settings page to use real worker tools
  - [ ] Remove mock tools

- [ ] **Phase 7: Worker Configuration**
  - [ ] Update worker config to point at app URL
  - [ ] Test worker registration and tool execution

- [ ] **Phase 8: Testing**
  - [ ] Start app with all API routes
  - [ ] Point worker at app URL
  - [ ] Verify registration works
  - [ ] Verify heartbeat works
  - [ ] Verify tool execution works
  - [ ] Verify agent streaming works
  - [ ] Verify UI shows real tools

- [ ] **Phase 9: Cleanup**
  - [ ] Remove hub-client.ts imports
  - [ ] Update documentation
  - [ ] Deprecate packages/hub
  - [ ] Deprecate packages/web

---

## Estimated Effort

| Phase | Files | Lines | Effort |
|-------|-------|-------|--------|
| 1. Database & Registry | 6 | ~500 | 3-4 hours |
| 2. Worker API Routes | 4 | ~200 | 2 hours |
| 3. Tool Executor | 1 | ~100 | 1 hour |
| 4. Worker Tools | 1 | ~150 | 1-2 hours |
| 5. Agent Runner | 5 | ~400 | 3-4 hours |
| 6. Update UI | 1 | ~50 | 30 min |
| 7-8. Config & Testing | - | - | 2-3 hours |
| **Total** | **18** | **~1,400** | **12-16 hours** |

---

## Design Decisions

### Tool Implementations Stay in `@remy/tools`

The current package separation is correct and intentional:

| Package | Contains | Rationale |
|---------|----------|-----------|
| `@remy/core` | Types, schemas, protocol | No runtime deps, imported everywhere |
| `@remy/tools` | Tool implementations (FsPlugin, ShellPlugin, etc.) | Has runtime deps (turndown, minimatch), loaded by workers |
| `@remy/worker` | Plugin loader, registry, runtime | Loads plugins based on config |

Workers load tool plugins from `@remy/tools`. The app doesn't need to import tool implementations directly - it only interacts with tools via the worker protocol.

### Zero Sync Handles Real-Time Updates

API routes use direct Drizzle database access. Zero's Postgres logical replication automatically syncs changes to connected clients. No additional work needed in API routes.

### Approvals Deferred to Separate Phase

Human-in-the-loop approval flow is out of scope for this migration. For now, all tools execute without approval (or with implicit auto-approve).

---

## Future Work

1. **Approval Flow** - Add human-in-the-loop approval for destructive tools
2. **OAuth Authentication** - Support OAuth in addition to API key auth
3. **Cost Tracking** - Track API usage costs per conversation
4. **Title Generation** - Auto-generate thread titles from first message
