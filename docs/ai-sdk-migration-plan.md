# Hub Agent Migration: OpenCode to AI SDK 6

## Executive Summary

This document outlines a comprehensive plan to migrate the Remy hub agent from the OpenCode sidecar architecture to AI SDK 6. This is a **big bang migration** with no fallback to the legacy design.

### Key Changes

- Replace OpenCode sidecar with AI SDK 6's `ToolLoopAgent`
- Implement Claude Max OAuth support via custom Anthropic provider
- Native tool approval via AI SDK's `needsApproval`
- Worker tools continue to work as-is (including any OpenCode-based tools)

### Timeline Estimate

- **Total: 2-3 weeks**
- Phase 1 (Foundation): 3-4 days
- Phase 2 (Agent Core): 4-5 days
- Phase 3 (Tool Integration): 3-4 days
- Phase 4 (Testing & Cleanup): 3-4 days

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Phase 1: Foundation Setup](#2-phase-1-foundation-setup)
3. [Phase 2: Agent Core Implementation](#3-phase-2-agent-core-implementation)
4. [Phase 3: Tool Integration](#4-phase-3-tool-integration)
5. [Phase 4: Testing & Cleanup](#5-phase-4-testing--cleanup)
6. [File-by-File Migration Guide](#6-file-by-file-migration-guide)
7. [Risk Assessment](#7-risk-assessment)
8. [Appendix: Example Worker Tools](#8-appendix-example-worker-tools)

---

## 1. Architecture Overview

### Current Architecture (OpenCode Sidecar)

```
┌─────────────────────────────────────────────────────────────────┐
│                           CLI                                   │
│  - Spawns OpenCode sidecar process (opencode serve)            │
│  - Spawns Hub server                                           │
│  - Spawns Workers                                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                         Hub Server                              │
│  ┌──────────────────┐                                          │
│  │ OpenCode Adapter │◄──HTTP──► OpenCode Sidecar (port 4096)   │
│  │ (@opencode-ai/sdk)│         - LLM orchestration             │
│  └──────────────────┘         - Session management             │
│           │                    - Built-in tools (unused)       │
│           ▼                                                    │
│  ┌──────────────────┐                                          │
│  │   MCP Server     │ ◄── Exposes worker tools to OpenCode     │
│  └──────────────────┘                                          │
│           │                                                    │
│           ▼                                                    │
│  ┌──────────────────┐                                          │
│  │ ApprovalManager  │ ◄── Custom approval flow                 │
│  └──────────────────┘                                          │
└─────────────────────────────────────────────────────────────────┘
```

### Target Architecture (AI SDK 6)

```
┌─────────────────────────────────────────────────────────────────┐
│                           CLI                                   │
│  - Spawns Hub server (NO OpenCode sidecar)                     │
│  - Spawns Workers                                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                         Hub Server                              │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                    AI SDK 6 Agent                         │ │
│  │  - ToolLoopAgent with Anthropic provider                  │ │
│  │  - Claude Max OAuth support (custom auth)                 │ │
│  │  - Native needsApproval for destructive tools             │ │
│  └───────────────────────────────────────────────────────────┘ │
│           │                                                    │
│           ▼                                                    │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                   Worker Tools (via SSE)                  │ │
│  │  - fs:read, fs:write, fs:list                            │ │
│  │  - shell:exec, shell:spawn                                │ │
│  │  - opencode:run (example - spawns opencode in a dir)     │ │
│  │  - any other worker-provided tools                        │ │
│  └───────────────────────────────────────────────────────────┘ │
│           │                                                    │
│           ▼                                                    │
│  ┌──────────────────┐                                          │
│  │  StreamManager   │ ◄── SSE to clients/workers (unchanged)   │
│  └──────────────────┘                                          │
└─────────────────────────────────────────────────────────────────┘
```

### Key Insight: OpenCode as a Worker Tool

In the new architecture, if you want to use OpenCode for specific tasks, you simply
create a worker tool plugin that spawns `opencode` in a directory. This is no different
from any other worker tool - it's just another plugin that happens to delegate to OpenCode.

This means:

- The hub doesn't know or care about OpenCode specifically
- Workers can provide any tools they want, including OpenCode-based ones
- Users can configure which workers/tools are available
- OpenCode tools use whatever config exists in the target directory

---

## 2. Phase 1: Foundation Setup

### 2.1 Install Dependencies

**File: `packages/hub/package.json`**

```json
{
  "dependencies": {
    // REMOVE
    "@opencode-ai/sdk": "...",

    // ADD
    "ai": "^6.0.0",
    "@ai-sdk/anthropic": "^1.0.0",
    "@ai-sdk/mcp": "^1.0.0",
    "zod": "^3.23.0"
  }
}
```

### 2.2 Create Anthropic OAuth Provider

Implement Claude Max subscription support per the provided spec.

**New File: `packages/hub/src/providers/anthropic-oauth.ts`**

```typescript
import { createAnthropic as createBaseAnthropic } from "@ai-sdk/anthropic";

/**
 * OAuth token provider interface for Claude Max subscriptions
 */
export interface AnthropicOAuthTokenProvider {
  /**
   * Returns a currently valid Bearer token.
   * Implementation should refresh internally if expired.
   */
  getAccessToken(): Promise<string>;

  /**
   * Optional: Called on auth failure to trigger refresh/retry
   */
  onAuthError?(err: unknown): Promise<void>;
}

/**
 * Auth configuration for Anthropic provider
 */
export type AnthropicAuth =
  | { mode: "apiKey"; apiKey: string }
  | {
      mode: "oauth";
      tokenProvider: AnthropicOAuthTokenProvider;
      betaHeader?: string; // default: 'oauth-2025-04-20'
    };

export interface CreateAnthropicOAuthOptions {
  auth: AnthropicAuth;
  baseURL?: string;
  headers?: Record<string, string>;
}

/**
 * Creates an Anthropic provider with OAuth support for Claude Max subscriptions
 */
export function createAnthropicWithOAuth(options: CreateAnthropicOAuthOptions) {
  const { auth, baseURL, headers: customHeaders } = options;

  if (auth.mode === "apiKey") {
    // Standard API key mode - use base provider
    return createBaseAnthropic({
      apiKey: auth.apiKey,
      baseURL,
      headers: customHeaders,
    });
  }

  // OAuth mode - custom fetch to inject Bearer token
  const betaHeader = auth.betaHeader ?? "oauth-2025-04-20";

  return createBaseAnthropic({
    apiKey: "", // Empty - we'll use Bearer token instead
    baseURL,
    headers: customHeaders,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const token = await auth.tokenProvider.getAccessToken();

      const headers = new Headers(init?.headers);

      // Set OAuth headers
      headers.set("Authorization", `Bearer ${token}`);
      headers.set("anthropic-beta", betaHeader);

      // Remove API key header (AI SDK sets this by default)
      headers.delete("x-api-key");

      const response = await fetch(input, { ...init, headers });

      // Handle auth failures with retry
      if (
        (response.status === 401 || response.status === 403) &&
        auth.tokenProvider.onAuthError
      ) {
        await auth.tokenProvider.onAuthError(
          new Error(`Auth failed: ${response.status}`)
        );

        // Retry once with fresh token
        const freshToken = await auth.tokenProvider.getAccessToken();
        headers.set("Authorization", `Bearer ${freshToken}`);

        return fetch(input, { ...init, headers });
      }

      return response;
    },
  });
}
```

### 2.3 Create Token Store Interface

**New File: `packages/hub/src/providers/token-store.ts`**

```typescript
import type { AnthropicOAuthTokenProvider } from "./anthropic-oauth";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
}

export interface TokenStore {
  getTokens(): Promise<StoredTokens | null>;
  setTokens(tokens: StoredTokens): Promise<void>;
  clearTokens(): Promise<void>;
}

/**
 * OAuth endpoints for token exchange/refresh
 */
const ANTHROPIC_TOKEN_URL = "https://console.anthropic.com/v1/oauth/token";

/**
 * Creates a token provider from a token store
 * Handles automatic refresh when tokens expire
 */
export function createTokenProvider(
  store: TokenStore,
  clientId: string
): AnthropicOAuthTokenProvider {
  let refreshPromise: Promise<string> | null = null;

  async function refreshTokens(): Promise<string> {
    const tokens = await store.getTokens();
    if (!tokens?.refreshToken) {
      throw new Error("No refresh token available - user must re-authenticate");
    }

    const response = await fetch(ANTHROPIC_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
        client_id: clientId,
      }),
    });

    if (!response.ok) {
      await store.clearTokens();
      throw new Error(`Token refresh failed: ${response.status}`);
    }

    const data = await response.json();
    const newTokens: StoredTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? tokens.refreshToken,
      expiresAtMs: Date.now() + data.expires_in * 1000,
    };

    await store.setTokens(newTokens);
    return newTokens.accessToken;
  }

  return {
    async getAccessToken(): Promise<string> {
      const tokens = await store.getTokens();

      if (!tokens) {
        throw new Error("No tokens available - user must authenticate");
      }

      // Check if token is expired or about to expire (5 min buffer)
      const expiresInMs = tokens.expiresAtMs - Date.now();
      if (expiresInMs < 5 * 60 * 1000) {
        // Refresh needed - ensure single-flight
        if (!refreshPromise) {
          refreshPromise = refreshTokens().finally(() => {
            refreshPromise = null;
          });
        }
        return refreshPromise;
      }

      return tokens.accessToken;
    },

    async onAuthError(err: unknown): Promise<void> {
      // Force refresh on auth error
      refreshPromise = refreshTokens().finally(() => {
        refreshPromise = null;
      });
      await refreshPromise;
    },
  };
}
```

---

## 3. Phase 2: Agent Core Implementation

### 3.1 Create Hub Agent

Replace the OpenCode adapter with a native AI SDK 6 agent.

**New File: `packages/hub/src/agent/index.ts`**

```typescript
import { ToolLoopAgent, tool, stepCountIs } from "ai";
import { z } from "zod";
import type { LanguageModel } from "ai";
import type { StreamManager } from "../streams";
import type { Store } from "../db/client";

export interface HubAgentConfig {
  model: LanguageModel;
  streamManager: StreamManager;
  store: Store;
  maxSteps?: number;
}

export interface ConversationContext {
  threadId: string;
  clientId: string;
}

/**
 * Creates the hub agent with worker tools
 *
 * All tools come from connected workers - there's no special handling
 * for any particular tool type. Workers register their tools on connection,
 * and the hub makes them available to the agent.
 */
export async function createHubAgent(
  config: HubAgentConfig,
  workerTools: Record<string, any>
) {
  const { model, streamManager, store, maxSteps = 20 } = config;

  const agent = new ToolLoopAgent({
    model,
    instructions: `You are a helpful assistant with access to various tools.
When using tools that modify files or execute commands, be careful and precise.
If a tool requires approval, wait for the user to approve before proceeding.`,
    tools: workerTools,
    stopWhen: stepCountIs(maxSteps),
  });

  return agent;
}

/**
 * Runs a conversation turn with the agent
 */
export async function runAgentConversation(
  agent: ToolLoopAgent<any, any>,
  prompt: string,
  context: ConversationContext,
  streamManager: StreamManager,
  onApprovalNeeded?: (approvalRequest: any) => Promise<boolean>
) {
  const { threadId, clientId } = context;

  // Notify streaming start
  streamManager.publish("client", clientId, {
    type: "assistant.streaming.start",
    threadId,
  });

  try {
    // Stream the response
    const stream = agent.stream({ prompt });

    let fullText = "";
    const toolCalls: any[] = [];
    const approvalRequests: any[] = [];

    for await (const part of stream.fullStream) {
      switch (part.type) {
        case "text-delta":
          fullText += part.textDelta;
          streamManager.publish("client", clientId, {
            type: "assistant.streaming.delta",
            threadId,
            delta: part.textDelta,
          });
          break;

        case "tool-call":
          toolCalls.push(part);
          streamManager.publish("client", clientId, {
            type: "tool.calling",
            threadId,
            toolName: part.toolName,
            toolCallId: part.toolCallId,
            input: part.args,
          });
          break;

        case "tool-result":
          streamManager.publish("client", clientId, {
            type: "tool.result",
            threadId,
            toolCallId: part.toolCallId,
            result: part.result,
          });
          break;

        case "tool-approval-request":
          approvalRequests.push(part);
          // Will be handled after stream
          break;
      }
    }

    // Handle approval requests
    if (approvalRequests.length > 0 && onApprovalNeeded) {
      for (const request of approvalRequests) {
        streamManager.publish("client", clientId, {
          type: "approval.requested",
          threadId,
          approvalId: request.approvalId,
          toolName: request.toolCall.toolName,
          input: request.toolCall.input,
        });
      }
    }

    // Notify streaming end
    streamManager.publish("client", clientId, {
      type: "assistant.streaming.end",
      threadId,
    });

    // Notify thread completed
    streamManager.publish("client", clientId, {
      type: "thread.completed",
      threadId,
    });

    return {
      text: fullText,
      toolCalls,
      approvalRequests,
    };
  } catch (error) {
    streamManager.publish("client", clientId, {
      type: "assistant.streaming.end",
      threadId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    throw error;
  }
}
```

### 3.2 Create Model Factory

**New File: `packages/hub/src/agent/model-factory.ts`**

```typescript
import { anthropic } from "@ai-sdk/anthropic";
import {
  createAnthropicWithOAuth,
  type AnthropicAuth,
} from "../providers/anthropic-oauth";

export interface ModelConfig {
  provider: "anthropic";
  modelId: string;
  auth: AnthropicAuth;
}

/**
 * Creates a language model based on configuration
 */
export function createModel(config: ModelConfig) {
  const { provider, modelId, auth } = config;

  if (provider !== "anthropic") {
    throw new Error(`Unsupported provider: ${provider}`);
  }

  if (auth.mode === "oauth") {
    const provider = createAnthropicWithOAuth({ auth });
    return provider(modelId);
  }

  // Standard API key mode
  return anthropic(modelId, {
    apiKey: auth.apiKey,
  });
}

/**
 * Default model configuration
 */
export function getDefaultModelConfig(apiKey?: string): ModelConfig {
  return {
    provider: "anthropic",
    modelId: "claude-haiku-4-5-20251001",
    auth: apiKey
      ? { mode: "apiKey", apiKey }
      : { mode: "apiKey", apiKey: process.env.ANTHROPIC_API_KEY ?? "" },
  };
}
```

---

## 4. Phase 3: Tool Integration

### 4.1 Convert Worker Tools to AI SDK Format

**New File: `packages/hub/src/agent/worker-tools.ts`**

```typescript
import { tool, dynamicTool } from "ai";
import { z } from "zod";
import type { StreamManager } from "../streams";
import type { Store } from "../db/client";
import { executeOnWorker } from "../mcp/executor";
import { getOnlineWorkers } from "../registry/workers";
import type { ToolDefinition } from "@remy/core";

/**
 * Converts a JSON Schema to a Zod schema (simplified)
 * For complex schemas, consider using a library like json-schema-to-zod
 */
function jsonSchemaToZod(jsonSchema: any): z.ZodTypeAny {
  // Simplified conversion - extend as needed
  if (!jsonSchema || jsonSchema.type !== "object") {
    return z.object({}).passthrough();
  }

  const shape: Record<string, z.ZodTypeAny> = {};
  const properties = jsonSchema.properties ?? {};
  const required = new Set(jsonSchema.required ?? []);

  for (const [key, prop] of Object.entries(properties) as [string, any][]) {
    let zodType: z.ZodTypeAny;

    switch (prop.type) {
      case "string":
        zodType = z.string();
        break;
      case "number":
        zodType = z.number();
        break;
      case "integer":
        zodType = z.number().int();
        break;
      case "boolean":
        zodType = z.boolean();
        break;
      case "array":
        zodType = z.array(z.any());
        break;
      case "object":
        zodType = z.object({}).passthrough();
        break;
      default:
        zodType = z.any();
    }

    if (prop.description) {
      zodType = zodType.describe(prop.description);
    }

    if (!required.has(key)) {
      zodType = zodType.optional();
    }

    shape[key] = zodType;
  }

  return z.object(shape);
}

/**
 * Creates AI SDK tools from worker tool definitions
 */
export async function createWorkerTools(
  store: Store,
  streamManager: StreamManager,
  approvalManager: any
): Promise<Record<string, any>> {
  const tools: Record<string, any> = {};
  const workers = await getOnlineWorkers(store);

  for (const worker of workers) {
    const workerTools = worker.tools as ToolDefinition[];

    for (const workerTool of workerTools) {
      const toolName = `${worker.id}:${workerTool.name}`;
      const needsApproval = workerTool.annotations?.destructiveHint === true;

      tools[toolName] = tool({
        description: workerTool.description,
        inputSchema: jsonSchemaToZod(workerTool.inputSchema),
        needsApproval,
        execute: async (args, { toolCallId, abortSignal }) => {
          try {
            const result = await executeOnWorker(
              streamManager,
              worker.id,
              workerTool.name,
              args,
              30000 // timeout
            );

            if (result.error) {
              return { error: result.error.message };
            }

            return result.result;
          } catch (error) {
            return {
              error:
                error instanceof Error
                  ? error.message
                  : "Tool execution failed",
            };
          }
        },
      });
    }
  }

  return tools;
}

/**
 * Refreshes worker tools when workers register/unregister
 */
export async function refreshWorkerTools(
  store: Store,
  streamManager: StreamManager,
  approvalManager: any
): Promise<Record<string, any>> {
  return createWorkerTools(store, streamManager, approvalManager);
}
```

### 4.2 Simplify Approval Manager

The approval logic is now handled by AI SDK's `needsApproval`. We only need to handle the UI interaction.

**Modified File: `packages/hub/src/approval/manager.ts`**

```typescript
import type { Store } from "../db/client";
import type { StreamManager } from "../streams";
import { generateId } from "@remy/core";

export interface ApprovalRequest {
  id: string;
  toolCallId: string;
  toolName: string;
  input: unknown;
  threadId: string;
  status: "pending" | "approved" | "denied" | "expired";
  createdAt: Date;
}

/**
 * Simplified ApprovalManager for AI SDK 6
 *
 * AI SDK handles the tool execution pause via needsApproval.
 * This manager handles:
 * 1. Storing approval requests in DB
 * 2. Notifying clients
 * 3. Receiving decisions
 * 4. Returning decisions to the caller
 */
export class ApprovalManager {
  private pendingResolvers = new Map<
    string,
    {
      resolve: (approved: boolean) => void;
      reject: (error: Error) => void;
      timeoutId: ReturnType<typeof setTimeout>;
    }
  >();

  constructor(
    private store: Store,
    private streamManager: StreamManager,
    private defaultTimeoutMs = 5 * 60 * 1000 // 5 minutes
  ) {}

  /**
   * Request approval for a tool execution
   * Called when AI SDK emits tool-approval-request
   */
  async requestApproval(
    threadId: string,
    clientId: string,
    toolCallId: string,
    toolName: string,
    input: unknown
  ): Promise<boolean> {
    const id = generateId("apr");

    // Store in DB
    // await this.store.commit(events.approvalCreated({ ... }))

    // Notify client
    this.streamManager.publish("client", clientId, {
      type: "approval.requested",
      id,
      threadId,
      toolCallId,
      toolName,
      input,
    });

    // Wait for decision
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingResolvers.delete(id);
        resolve(false); // Timeout = denied
      }, this.defaultTimeoutMs);

      this.pendingResolvers.set(id, { resolve, reject, timeoutId });
    });
  }

  /**
   * Resolve a pending approval
   * Called when client sends approval.resolve command
   */
  resolveApproval(id: string, approved: boolean): void {
    const pending = this.pendingResolvers.get(id);
    if (pending) {
      clearTimeout(pending.timeoutId);
      this.pendingResolvers.delete(id);
      pending.resolve(approved);
    }
  }

  /**
   * Cancel all pending approvals for a thread
   */
  cancelThread(threadId: string): void {
    // Implementation depends on how we track thread -> approval mapping
  }
}
```

---

## 5. Phase 4: Testing & Cleanup

### 5.1 Update Server Routes

**Modified File: `packages/hub/src/server.ts`**

Key changes:

- Remove OpenCode URL configuration
- Initialize AI SDK agent on startup
- Update message handling to use agent

```typescript
// Key changes to server.ts

import { createHubAgent, runAgentConversation } from "./agent";
import { createModel, getDefaultModelConfig } from "./agent/model-factory";
import { createWorkerTools } from "./agent/worker-tools";

export interface ServerOptions {
  store: Store;
  port?: number;
  hostname?: string;
  verbose?: boolean;
  // REMOVED: opencodeUrl
  modelConfig?: ModelConfig;
  sync?: HubSyncConfig;
}

export async function createServer(options: ServerOptions) {
  const {
    store,
    port = 3000,
    hostname = "localhost",
    modelConfig = getDefaultModelConfig(),
  } = options;

  // Create model
  const model = createModel(modelConfig);

  // Create tools from connected workers
  // Workers register their tools on connection - this includes any OpenCode-based tools
  const workerTools = await createWorkerTools(
    store,
    streamManager,
    approvalManager
  );

  // Create agent with worker tools
  const agent = await createHubAgent(
    { model, streamManager, store },
    workerTools
  );

  // ... rest of server setup

  // Handle message.send command
  app.post("/clients/:id/commands", async (c) => {
    const { id: clientId } = c.req.param();
    const command = await c.req.json();

    if (command.type === "message.send") {
      const { threadId, content } = command;

      // Run agent conversation
      const result = await runAgentConversation(
        agent,
        content,
        { threadId, clientId },
        streamManager
      );

      return c.json({ success: true, result });
    }

    // ... other commands
  });
}
```

### 5.2 Update CLI Dev Command

**Modified File: `packages/cli/src/commands/dev.ts`**

Key changes:

- Remove OpenCode sidecar spawning
- Remove --opencode-port flag
- Remove waitForOpenCode function

```typescript
// Key changes to dev.ts

// REMOVE these:
// - opencodeProcess variable
// - waitForOpenCode function
// - --opencode-port CLI option
// - OpenCode process spawning
// - OpenCode in shutdown sequence

export const devCommand = new Command("dev")
  .description("Start the Remy development environment")
  .option("-p, --port <port>", "Hub server port", "3100")
  .option("--ds-port <port>", "Durable Streams port", "4437")
  // REMOVED: .option('--opencode-port <port>', 'OpenCode port', '4096')
  .option("--no-sync", "Disable sync")
  .option("--data-dir <path>", "Persistent database directory")
  .option("--in-memory", "Use in-memory database")
  .option("-v, --verbose", "Enable verbose logging")
  .action(async (options) => {
    // Start Durable Streams server
    // Start Hub server (NO OpenCode sidecar)
    // Start Worker runtime
    // Simplified startup sequence
  });
```

### 5.3 Remove Deprecated Files

Delete the following files:

- `packages/hub/src/adapter/index.ts`
- `packages/hub/src/adapter/event-bridge.ts`
- `packages/hub/src/adapter/session-sync.ts`
- `packages/hub/src/adapter/config.ts`

### 5.4 Update Package Dependencies

```bash
# In packages/hub
bun remove @opencode-ai/sdk

# Add new dependencies
bun add ai@^6.0.0 @ai-sdk/anthropic@^1.0.0 @ai-sdk/mcp@^1.0.0
```

### 5.5 Integration Tests

Create tests for:

1. **Agent initialization**
   - Model creation with API key
   - Model creation with OAuth
   - Tool loading from workers

2. **Tool execution**
   - Worker tool execution
   - Approval flow for destructive tools

3. **Streaming**
   - Text streaming to clients
   - Tool call/result streaming
   - Error handling

4. **OAuth flow**
   - Token refresh
   - Auth error retry

---

## 6. File-by-File Migration Guide

### Files to CREATE

| File                                            | Purpose                          |
| ----------------------------------------------- | -------------------------------- |
| `packages/hub/src/providers/anthropic-oauth.ts` | OAuth-enabled Anthropic provider |
| `packages/hub/src/providers/token-store.ts`     | Token storage interface          |
| `packages/hub/src/agent/index.ts`               | Hub agent factory                |
| `packages/hub/src/agent/model-factory.ts`       | Model creation                   |
| `packages/hub/src/agent/worker-tools.ts`        | Worker tool conversion           |

### Files to MODIFY

| File                                   | Changes                               |
| -------------------------------------- | ------------------------------------- |
| `packages/hub/src/server.ts`           | Remove OpenCode URL, use AI SDK agent |
| `packages/hub/src/approval/manager.ts` | Simplify for AI SDK needsApproval     |
| `packages/cli/src/commands/dev.ts`     | Remove OpenCode sidecar               |
| `packages/hub/package.json`            | Update dependencies                   |

### Files to DELETE

| File                                       | Reason                |
| ------------------------------------------ | --------------------- |
| `packages/hub/src/adapter/index.ts`        | Replaced by agent/    |
| `packages/hub/src/adapter/event-bridge.ts` | AI SDK handles events |
| `packages/hub/src/adapter/session-sync.ts` | No longer needed      |
| `packages/hub/src/adapter/config.ts`       | Configuration moved   |

### Files UNCHANGED

| File                                | Reason                      |
| ----------------------------------- | --------------------------- |
| `packages/hub/src/streams/index.ts` | Still used for SSE          |
| `packages/hub/src/mcp/server.ts`    | Still exposes tools         |
| `packages/hub/src/mcp/executor.ts`  | Still routes to workers     |
| `packages/hub/src/registry/*`       | Worker management unchanged |
| `packages/worker/*`                 | Worker system unchanged     |
| `packages/client/*`                 | Client unchanged            |

---

## 7. Risk Assessment

### High Risk

| Risk                             | Mitigation                                                          |
| -------------------------------- | ------------------------------------------------------------------- |
| OAuth token refresh fails        | Implement robust error handling, clear tokens on persistent failure |
| Streaming format incompatibility | Test thoroughly with existing client                                |
| Tool schema conversion errors    | Add validation and fallback to dynamic tools                        |

### Medium Risk

| Risk                         | Mitigation                           |
| ---------------------------- | ------------------------------------ |
| Worker tool discovery timing | Refresh tools on worker registration |
| Approval UI changes          | Coordinate with client team          |

### Low Risk

| Risk                    | Mitigation                    |
| ----------------------- | ----------------------------- |
| AI SDK 6 API changes    | Pin version, monitor releases |
| Performance differences | Profile and optimize          |

---

## 8. Appendix: Example Worker Tools

### OpenCode Worker Tool Plugin

As an example of how to create a worker tool that delegates to OpenCode, here's a
complete plugin implementation. This is **not** part of the hub - it's a regular
worker plugin that can be loaded like any other tool.

**File: `packages/tools/opencode/src/index.ts`**

```typescript
import { spawn } from "bun";
import { existsSync } from "fs";
import type { ToolPlugin, ToolDefinition, ToolResult } from "@remy/core";

const OPENCODE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

/**
 * OpenCode worker tool plugin
 *
 * This is a regular worker plugin that provides a tool to delegate tasks
 * to OpenCode running in a specific directory. It's no different from
 * any other worker tool - fs, shell, etc.
 */
export const plugin: ToolPlugin = {
  namespace: "opencode",

  tools: [
    {
      name: "run",
      description: `Delegate a task to OpenCode, an AI coding agent that runs in a specific directory.
Use this when:
- You need to perform complex coding tasks in a specific project
- The task requires OpenCode's built-in tools (file editing, shell commands, etc.)
- You want the task executed with the project's specific OpenCode configuration

OpenCode will run with whatever tools and settings are configured in that directory.`,
      inputSchema: {
        type: "object",
        properties: {
          directory: {
            type: "string",
            description:
              "Absolute path to the directory where OpenCode should run",
          },
          prompt: {
            type: "string",
            description: "The task or question to send to OpenCode",
          },
          timeout: {
            type: "number",
            description: "Timeout in milliseconds (default: 5 minutes)",
          },
        },
        required: ["directory", "prompt"],
      },
      annotations: {
        destructiveHint: true, // Requires approval - OpenCode can modify files
      },
    },
  ],

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (toolName !== "run") {
      return { error: `Unknown tool: ${toolName}` };
    }

    const {
      directory,
      prompt,
      timeout = OPENCODE_TIMEOUT_MS,
    } = args as {
      directory: string;
      prompt: string;
      timeout?: number;
    };

    // Validate directory exists
    if (!existsSync(directory)) {
      return {
        success: false,
        error: `Directory does not exist: ${directory}`,
      };
    }

    try {
      // Spawn OpenCode with the prompt
      // Using non-interactive mode with --prompt flag
      const proc = spawn({
        cmd: ["opencode", "--prompt", prompt],
        cwd: directory,
        stdout: "pipe",
        stderr: "pipe",
      });

      // Set up timeout
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          proc.kill();
          reject(new Error(`OpenCode timed out after ${timeout}ms`));
        }, timeout);
      });

      // Wait for completion or timeout
      const [exitCode, stdout, stderr] = await Promise.race([
        Promise.all([
          proc.exited,
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
        ]),
        timeoutPromise,
      ]);

      if (exitCode !== 0) {
        return {
          success: false,
          error: `OpenCode exited with code ${exitCode}`,
          stderr: stderr.slice(-2000),
        };
      }

      return {
        success: true,
        output: stdout.slice(-10000),
      };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "OpenCode execution failed",
      };
    }
  },
};

export default plugin;
```

**Usage in worker config:**

```yaml
# worker.yaml
plugins:
  - package: "@remy/tools-fs"
  - package: "@remy/tools-shell"
  - package: "@remy/tools-opencode" # Just another plugin
```

The hub agent will see this as `opencode:run` alongside `fs:read`, `shell:exec`, etc.
There's nothing special about it from the hub's perspective.

---

## Appendix: OAuth Flow for Claude Max

### User Authentication Flow

```
1. User runs `remy auth` command
2. CLI generates PKCE verifier + challenge
3. CLI opens browser to Anthropic authorize URL:
   https://claude.ai/oauth/authorize
     ?client_id={CLIENT_ID}
     &redirect_uri=https://console.anthropic.com/oauth/code/callback
     &response_type=code
     &code_challenge={challenge}
     &code_challenge_method=S256
     &scope=user:inference
4. User authorizes in browser
5. Anthropic redirects to callback with code
6. CLI exchanges code for tokens via POST to:
   https://console.anthropic.com/v1/oauth/token
7. CLI stores tokens securely (OS keychain or encrypted file)
8. Hub loads tokens via TokenStore interface
```

### Required Scopes

- `user:inference` - Minimum required for API calls
- `user:profile` - Optional, for user info

### Token Storage Recommendations

1. **macOS**: Use Keychain via `keytar` or `@aspect-build/macos-keychain`
2. **Linux**: Use libsecret via `keytar`
3. **Windows**: Use Credential Manager via `keytar`
4. **Fallback**: Encrypted file in `~/.remy/tokens.enc`

---

## Appendix: Configuration Schema

**File: `~/.remy/config.yaml`**

```yaml
# Model configuration
model:
  provider: anthropic
  modelId: claude-haiku-4-5-20251001

# Authentication
auth:
  # Option 1: API key (from env or direct)
  mode: apiKey
  apiKey: ${ANTHROPIC_API_KEY}

  # Option 2: OAuth (Claude Max subscription)
  # mode: oauth
  # clientId: your-registered-client-id

# Hub settings
hub:
  port: 3100
  maxSteps: 20

# Worker configuration
worker:
  plugins:
    - package: "@remy/tools-fs"
    - package: "@remy/tools-shell"
    # Add any other tool plugins here, including opencode if desired:
    # - package: '@remy/tools-opencode'
```
