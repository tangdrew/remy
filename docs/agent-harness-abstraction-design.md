# Agent Harness Abstraction: Multi-SDK Support Design

## Executive Summary

This document outlines a design for abstracting the agent execution layer in Remy to support multiple SDK backends: **Vercel AI SDK** (current), **Claude Code SDK**, and **OpenCode SDK**. The abstraction enables A/B testing different harnesses, task-specific routing, and eliminates vendor lock-in while preserving Remy's distributed worker architecture and Zero-based persistence.

### Key Design Goals

1. **No lock-in** - Switch harnesses via configuration or code
2. **A/B testing** - Measure which SDK performs better for different tasks
3. **Task-specific routing** - Use the best harness for each task type
4. **Preserve architecture** - Keep distributed workers and Zero persistence
5. **Incremental adoption** - Migrate gradually without big-bang risk

### Timeline Estimate

- **Total: 2-3 weeks**
- Phase 1 (Core Abstraction): 3-4 days
- Phase 2 (Vercel Harness): 2-3 days
- Phase 3 (Claude Code Harness): 3-4 days
- Phase 4 (OpenCode Harness): 3-4 days
- Phase 5 (Integration & Testing): 3-4 days

---

## Table of Contents

1. [Background: SDK Comparison](#1-background-sdk-comparison)
2. [Architecture Overview](#2-architecture-overview)
3. [Core Abstraction Design](#3-core-abstraction-design)
4. [Harness Implementations](#4-harness-implementations)
5. [Distributed Worker Integration](#5-distributed-worker-integration)
6. [Persistence Strategy](#6-persistence-strategy)
7. [Implementation Plan](#7-implementation-plan)
8. [File-by-File Guide](#8-file-by-file-guide)
9. [Risk Assessment](#9-risk-assessment)
10. [Appendix: Research Findings](#10-appendix-research-findings)

---

## 1. Background: SDK Comparison

### Feature Comparison Matrix

| Feature | Vercel AI SDK | Claude Code SDK | OpenCode SDK |
|---------|--------------|-----------------|--------------|
| **Streaming Model** | Callbacks (`onStepFinish`) | Async generator (`query()`) | HTTP server + SSE |
| **Tool Execution** | Developer-implemented | Automatic via SDK | Agent hierarchy dispatch |
| **Built-in Tools** | None | Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch, Task | bash, edit, write, read, grep, glob, patch, skill, todowrite, webfetch, question, lsp |
| **Subagent Support** | None (DIY) | First-class (`agents` option) | Primary + Subagent hierarchy |
| **Session Management** | Manual (reload from DB) | Resume/fork via session IDs | Full CRUD, fork, revert, compaction |
| **Human-in-the-Loop** | Custom tool implementation | Hooks (PreToolUse, PostToolUse) | Permission system (allow/ask/deny) |
| **Approval Workflow** | Broken in current impl | Hook-based interception | Declarative config + glob patterns |
| **Observability** | `onStepFinish` only | Rich hook system | Plugin event architecture |
| **Provider Support** | Multi-provider (OpenAI, Anthropic, etc.) | Claude only | Configurable per-agent |
| **Persistence** | App-managed | `~/.claude/sessions/` | SQLite database |
| **Runtime** | npm package | Claude Code runtime required | Separate server process |
| **MCP Support** | Not built-in | Via `createSdkMcpServer` | Native (local + remote with OAuth) |

### Current Implementation (Vercel AI SDK)

**Location:** `packages/app/src/agent/`

```
packages/app/src/agent/
├── index.ts           # runAgentWithStreaming() - main loop
├── worker-tools.ts    # createWorkerTools() - tool dispatch
├── thread-control.ts  # request_user_input tool
└── model-factory.ts   # Anthropic model creation
```

**Key Patterns:**
- Uses `streamText()` with `stopWhen: stepCountIs(maxSteps)`
- `onStepFinish` callback creates message parts in Zero
- Parts-based model: text, tool_call, tool_result stored separately
- StreamingManager broadcasts to SSE clients

### Why Abstract?

| Concern | Current State | With Abstraction |
|---------|--------------|------------------|
| SDK choice | Locked to Vercel AI SDK | Runtime configurable |
| Performance testing | Cannot compare | A/B test different harnesses |
| Task optimization | One-size-fits-all | Route by task type |
| Future SDKs | Requires rewrite | Add new harness implementation |
| Risk | All eggs in one basket | Fallback options |

---

## 2. Architecture Overview

### Current Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Remy Server                              │
│                       (packages/app)                             │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                    Agent Loop                             │   │
│  │              (Vercel AI SDK streamText)                   │   │
│  │                                                           │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐       │   │
│  │  │ onStepFinish│  │ Tool Exec   │  │ Streaming   │       │   │
│  │  │ (callbacks) │  │ (dispatch)  │  │ (SSE)       │       │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘       │   │
│  └──────────────────────────────────────────────────────────┘   │
│                              │                                   │
│                              ▼                                   │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                   Zero Persistence                        │   │
│  │  threads | messages | message_parts | workers | approvals │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                               │
          ┌────────────────────┼────────────────────┐
          │                    │                    │
          ▼                    ▼                    ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │   MacBook   │     │     VPS     │     │   Other     │
   │   Worker    │     │   Worker    │     │   Worker    │
   │ - iMessage  │     │ - Obsidian  │     │             │
   │ - Codebase  │     │ - Notes     │     │             │
   └─────────────┘     └─────────────┘     └─────────────┘
```

### Target Architecture (With Harness Abstraction)

```
┌─────────────────────────────────────────────────────────────────┐
│                         Remy Server                              │
│                       (packages/app)                             │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                   Harness Factory                         │   │
│  │            createHarness(type): AgentHarness              │   │
│  └─────────────────────────┬────────────────────────────────┘   │
│                            │                                     │
│       ┌────────────────────┼────────────────────┐               │
│       │                    │                    │               │
│       ▼                    ▼                    ▼               │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐         │
│  │   Vercel    │    │ Claude Code │    │  OpenCode   │         │
│  │   Harness   │    │   Harness   │    │   Harness   │         │
│  │             │    │             │    │             │         │
│  │ streamText()│    │  query()    │    │ HTTP client │         │
│  └──────┬──────┘    └──────┬──────┘    └──────┬──────┘         │
│         │                  │                  │                 │
│         └──────────────────┼──────────────────┘                 │
│                            │                                     │
│                            ▼                                     │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              Unified Event Stream                         │   │
│  │     AsyncIterable<AgentEvent> (text|tool_call|result)    │   │
│  └──────────────────────────────────────────────────────────┘   │
│                            │                                     │
│              ┌─────────────┼─────────────┐                      │
│              │             │             │                      │
│              ▼             ▼             ▼                      │
│         ┌─────────┐  ┌──────────┐  ┌───────────┐               │
│         │  Zero   │  │ Streaming│  │ Metrics   │               │
│         │ Persist │  │ Manager  │  │ Collector │               │
│         └─────────┘  └──────────┘  └───────────┘               │
└─────────────────────────────────────────────────────────────────┘
                               │
          ┌────────────────────┼────────────────────┐
          ▼                    ▼                    ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │   MacBook   │     │     VPS     │     │   Other     │
   │   Worker    │     │   Worker    │     │   Worker    │
   └─────────────┘     └─────────────┘     └─────────────┘
```

### Package Structure

```
packages/
├── app/                      # Existing web app
│   └── src/
│       └── agent/
│           ├── index.ts      # MODIFY: Use harness abstraction
│           └── ...
│
├── agent-harness/            # NEW: Harness abstraction package
│   ├── src/
│   │   ├── index.ts          # Factory + re-exports
│   │   ├── types.ts          # Core interfaces
│   │   ├── harnesses/
│   │   │   ├── vercel.ts     # Vercel AI SDK implementation
│   │   │   ├── claude-code.ts# Claude Code SDK implementation
│   │   │   └── opencode.ts   # OpenCode SDK implementation
│   │   └── utils/
│   │       ├── schema.ts     # JSON Schema <-> Zod conversion
│   │       └── messages.ts   # Message format conversion
│   ├── package.json
│   └── tsconfig.json
│
└── core/                     # Existing shared types
    └── src/types/
        └── tool.ts           # ToolDefinition (unchanged)
```

---

## 3. Core Abstraction Design

### Type Definitions

**File: `packages/agent-harness/src/types.ts`**

```typescript
/**
 * Core interface that all harnesses implement
 */
export interface AgentHarness {
  /**
   * Run the agent and yield events as they occur
   */
  run(params: AgentRunParams): AsyncIterable<AgentEvent>;
  
  /**
   * Optional: Get harness-specific capabilities
   */
  getCapabilities?(): HarnessCapabilities;
}

/**
 * Parameters for running an agent
 */
export interface AgentRunParams {
  // === Core ===
  /** The user's prompt/message */
  prompt: string;
  
  /** System prompt for the agent */
  systemPrompt?: string;
  
  // === Context ===
  /** Previous messages for conversation continuity */
  messages?: ConversationMessage[];
  
  /** SDK-managed session ID (for resume/fork) */
  sessionId?: string;
  
  // === Tools ===
  /** Tool definitions with execute functions */
  tools: ToolDefinition[];
  
  // === Limits ===
  /** Maximum tool execution steps */
  maxSteps?: number;
  
  /** Timeout in milliseconds */
  timeoutMs?: number;
  
  // === Hooks ===
  /** Called before tool execution for approval */
  onToolCall?: (call: ToolCall) => Promise<ToolCallDecision>;
  
  /** Called on each event for observability */
  onEvent?: (event: AgentEvent) => void;
}

/**
 * Unified event type emitted by all harnesses
 */
export interface AgentEvent {
  type: 'text' | 'tool_call' | 'tool_result' | 'error' | 'done' | 'session_init';
  
  /** Timestamp of the event */
  timestamp: number;
  
  // === For 'text' ===
  /** Text content (may be partial/streaming) */
  content?: string;
  
  /** Whether this is a streaming delta vs complete */
  isPartial?: boolean;
  
  // === For 'tool_call' ===
  toolCallId?: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  
  // === For 'tool_result' ===
  toolResult?: unknown;
  toolError?: string;
  
  // === For 'error' ===
  error?: Error;
  
  // === For 'session_init' ===
  /** SDK session ID (for resume capability) */
  sdkSessionId?: string;
  
  // === Metadata ===
  /** Original SDK event for debugging */
  raw?: unknown;
}

/**
 * Tool definition compatible with all harnesses
 */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JSONSchema;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
  
  /** Hints for approval logic */
  annotations?: {
    destructiveHint?: boolean;
    readOnlyHint?: boolean;
    idempotentHint?: boolean;
    approvalTimeoutMs?: number;
  };
}

/**
 * Tool call information for approval hook
 */
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/**
 * Decision from approval hook
 */
export type ToolCallDecision = 
  | { allow: true }
  | { deny: true; reason: string };

/**
 * Previous conversation message
 */
export interface ConversationMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string | ToolResultContent[];
}

export interface ToolResultContent {
  type: 'tool_result';
  toolCallId: string;
  result: unknown;
}

/**
 * Harness capabilities for feature detection
 */
export interface HarnessCapabilities {
  supportsSessionResume: boolean;
  supportsSessionFork: boolean;
  supportsSubagents: boolean;
  supportsStructuredOutput: boolean;
  supportsMcp: boolean;
  builtInTools: string[];
}

/**
 * JSON Schema type (simplified)
 */
export interface JSONSchema {
  type: 'object';
  properties?: Record<string, {
    type: string;
    description?: string;
    enum?: string[];
  }>;
  required?: string[];
}
```

### Factory Implementation

**File: `packages/agent-harness/src/index.ts`**

```typescript
import type { AgentHarness } from './types';
import { VercelHarness } from './harnesses/vercel';
import { ClaudeCodeHarness } from './harnesses/claude-code';
import { OpenCodeHarness } from './harnesses/opencode';

export type HarnessType = 'vercel' | 'claude-code' | 'opencode';

export interface HarnessConfig {
  type: HarnessType;
  
  // Vercel-specific
  model?: string;
  apiKey?: string;
  
  // Claude Code-specific
  disableBuiltInTools?: boolean;
  
  // OpenCode-specific
  serverUrl?: string;
}

/**
 * Factory function to create a harness instance
 */
export function createHarness(config: HarnessConfig): AgentHarness {
  switch (config.type) {
    case 'vercel':
      return new VercelHarness({
        model: config.model ?? 'claude-sonnet-4-20250514',
        apiKey: config.apiKey,
      });
      
    case 'claude-code':
      return new ClaudeCodeHarness({
        disableBuiltInTools: config.disableBuiltInTools ?? true,
      });
      
    case 'opencode':
      return new OpenCodeHarness({
        serverUrl: config.serverUrl ?? 'http://localhost:4096',
      });
      
    default:
      throw new Error(`Unknown harness type: ${config.type}`);
  }
}

// Re-export types
export * from './types';
export { VercelHarness } from './harnesses/vercel';
export { ClaudeCodeHarness } from './harnesses/claude-code';
export { OpenCodeHarness } from './harnesses/opencode';
```

---

## 4. Harness Implementations

### 4.1 Vercel AI SDK Harness

**File: `packages/agent-harness/src/harnesses/vercel.ts`**

```typescript
import { streamText, type Tool } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import type { 
  AgentHarness, 
  AgentRunParams, 
  AgentEvent, 
  ToolDefinition,
  HarnessCapabilities 
} from '../types';
import { jsonSchemaToZod } from '../utils/schema';

export interface VercelHarnessConfig {
  model?: string;
  apiKey?: string;
}

export class VercelHarness implements AgentHarness {
  private model: string;
  private apiKey?: string;
  
  constructor(config: VercelHarnessConfig = {}) {
    this.model = config.model ?? 'claude-sonnet-4-20250514';
    this.apiKey = config.apiKey;
  }
  
  async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
    const anthropic = createAnthropic({ 
      apiKey: this.apiKey ?? process.env.ANTHROPIC_API_KEY 
    });
    
    const tools = this.convertTools(params.tools, params.onToolCall);
    const messages = this.buildMessages(params.messages, params.prompt);
    
    const result = await streamText({
      model: anthropic(this.model),
      system: params.systemPrompt,
      messages,
      tools,
      maxSteps: params.maxSteps ?? 20,
    });
    
    // Stream events from fullStream
    for await (const part of result.fullStream) {
      const event = this.convertStreamPart(part);
      if (event) {
        params.onEvent?.(event);
        yield event;
      }
    }
    
    yield { type: 'done', timestamp: Date.now() };
  }
  
  getCapabilities(): HarnessCapabilities {
    return {
      supportsSessionResume: false,
      supportsSessionFork: false,
      supportsSubagents: false,
      supportsStructuredOutput: true,
      supportsMcp: false,
      builtInTools: [],
    };
  }
  
  private convertTools(
    tools: ToolDefinition[],
    onToolCall?: AgentRunParams['onToolCall']
  ): Record<string, Tool> {
    const converted: Record<string, Tool> = {};
    
    for (const tool of tools) {
      converted[tool.name] = {
        description: tool.description,
        parameters: jsonSchemaToZod(tool.parameters),
        execute: async (args) => {
          // Approval hook
          if (onToolCall) {
            const decision = await onToolCall({
              id: crypto.randomUUID(),
              name: tool.name,
              args,
            });
            if (!decision.allow) {
              return { error: 'Denied', reason: (decision as any).reason };
            }
          }
          return await tool.execute(args);
        },
      };
    }
    
    return converted;
  }
  
  private buildMessages(
    messages: AgentRunParams['messages'],
    prompt: string
  ) {
    const result = messages?.map(m => ({
      role: m.role as 'user' | 'assistant',
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    })) ?? [];
    
    result.push({ role: 'user', content: prompt });
    return result;
  }
  
  private convertStreamPart(part: any): AgentEvent | null {
    const timestamp = Date.now();
    
    switch (part.type) {
      case 'text-delta':
        return { 
          type: 'text', 
          content: part.textDelta, 
          isPartial: true,
          timestamp,
          raw: part 
        };
        
      case 'tool-call':
        return {
          type: 'tool_call',
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          toolArgs: part.args,
          timestamp,
          raw: part,
        };
        
      case 'tool-result':
        return {
          type: 'tool_result',
          toolCallId: part.toolCallId,
          toolResult: part.result,
          timestamp,
          raw: part,
        };
        
      case 'error':
        return { 
          type: 'error', 
          error: part.error, 
          timestamp,
          raw: part 
        };
        
      default:
        return null;
    }
  }
}
```

### 4.2 Claude Code SDK Harness

**File: `packages/agent-harness/src/harnesses/claude-code.ts`**

```typescript
import { query, createSdkMcpServer, tool as mcpTool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { 
  AgentHarness, 
  AgentRunParams, 
  AgentEvent, 
  ToolDefinition,
  HarnessCapabilities 
} from '../types';
import { jsonSchemaToZodRecord } from '../utils/schema';

export interface ClaudeCodeHarnessConfig {
  disableBuiltInTools?: boolean;
}

export class ClaudeCodeHarness implements AgentHarness {
  private disableBuiltInTools: boolean;
  
  constructor(config: ClaudeCodeHarnessConfig = {}) {
    this.disableBuiltInTools = config.disableBuiltInTools ?? true;
  }
  
  async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
    // Create MCP server with our tools
    const toolServer = this.createToolServer(params.tools);
    
    // Build options
    const options: any = {
      mcpServers: { 'remy-tools': toolServer },
      allowedTools: params.tools.map(t => `mcp__remy-tools__${t.name}`),
      maxTurns: params.maxSteps ?? 20,
    };
    
    // Disable built-in tools for distributed worker architecture
    if (this.disableBuiltInTools) {
      options.disallowedTools = [
        'Read', 'Write', 'Edit', 'Bash', 'Glob', 'Grep', 
        'WebFetch', 'WebSearch', 'Task'
      ];
    }
    
    // Session resume
    if (params.sessionId) {
      options.resume = params.sessionId;
    }
    
    // Approval via hooks
    if (params.onToolCall) {
      options.hooks = {
        PreToolUse: [{
          matcher: '.*',
          hooks: [this.createApprovalHook(params.onToolCall)]
        }]
      };
    }
    
    // Build prompt with history if needed
    const promptContent = params.messages
      ? this.buildPromptWithHistory(params.messages, params.prompt, params.systemPrompt)
      : params.prompt;
    
    // Run query
    const session = query({
      prompt: promptContent,
      options,
    });
    
    // Convert and yield events
    for await (const msg of session) {
      const event = this.convertMessage(msg);
      if (event) {
        params.onEvent?.(event);
        yield event;
      }
    }
    
    yield { type: 'done', timestamp: Date.now() };
  }
  
  getCapabilities(): HarnessCapabilities {
    return {
      supportsSessionResume: true,
      supportsSessionFork: true,
      supportsSubagents: true,
      supportsStructuredOutput: true,
      supportsMcp: true,
      builtInTools: [
        'Read', 'Write', 'Edit', 'Bash', 'Glob', 'Grep',
        'WebFetch', 'WebSearch', 'Task', 'AskUserQuestion'
      ],
    };
  }
  
  private createToolServer(tools: ToolDefinition[]) {
    return createSdkMcpServer({
      name: 'remy-tools',
      version: '1.0.0',
      tools: tools.map(tool =>
        mcpTool(
          tool.name,
          tool.description,
          jsonSchemaToZodRecord(tool.parameters),
          async (args) => {
            const result = await tool.execute(args);
            return {
              content: [{ type: 'text', text: JSON.stringify(result) }]
            };
          }
        )
      ),
    });
  }
  
  private createApprovalHook(onToolCall: NonNullable<AgentRunParams['onToolCall']>) {
    return async (input: any) => {
      const decision = await onToolCall({
        id: input.tool_use_id,
        name: input.tool_name,
        args: input.tool_input,
      });
      
      return {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: decision.allow ? 'allow' : 'deny',
          permissionDecisionReason: decision.allow ? undefined : (decision as any).reason,
        }
      };
    };
  }
  
  private convertMessage(msg: any): AgentEvent | null {
    const timestamp = Date.now();
    
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init') {
          return {
            type: 'session_init',
            sdkSessionId: msg.session_id,
            timestamp,
            raw: msg,
          };
        }
        return null;
        
      case 'assistant':
        if (msg.message?.content) {
          const textContent = msg.message.content.find((c: any) => c.type === 'text');
          if (textContent) {
            return { 
              type: 'text', 
              content: textContent.text, 
              timestamp,
              raw: msg 
            };
          }
        }
        return null;
        
      case 'result':
        return null; // Final result, we emit 'done' separately
        
      default:
        return null;
    }
  }
  
  private buildPromptWithHistory(
    messages: AgentRunParams['messages'],
    prompt: string,
    systemPrompt?: string
  ): string {
    let result = '';
    
    if (systemPrompt) {
      result += `System: ${systemPrompt}\n\n`;
    }
    
    if (messages) {
      result += messages.map(m => {
        const content = typeof m.content === 'string' 
          ? m.content 
          : JSON.stringify(m.content);
        return `${m.role}: ${content}`;
      }).join('\n\n');
      result += '\n\n';
    }
    
    result += `user: ${prompt}`;
    return result;
  }
}
```

### 4.3 OpenCode SDK Harness

**File: `packages/agent-harness/src/harnesses/opencode.ts`**

```typescript
import { createOpencodeClient } from '@opencode-ai/sdk';
import type { 
  AgentHarness, 
  AgentRunParams, 
  AgentEvent, 
  HarnessCapabilities 
} from '../types';

export interface OpenCodeHarnessConfig {
  serverUrl?: string;
}

export class OpenCodeHarness implements AgentHarness {
  private serverUrl: string;
  private client: ReturnType<typeof createOpencodeClient>;
  
  constructor(config: OpenCodeHarnessConfig = {}) {
    this.serverUrl = config.serverUrl ?? 'http://localhost:4096';
    this.client = createOpencodeClient({ baseUrl: this.serverUrl });
  }
  
  async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
    // Create or resume session
    const sessionId = params.sessionId ?? await this.createSession();
    
    yield {
      type: 'session_init',
      sdkSessionId: sessionId,
      timestamp: Date.now(),
    };
    
    // Build content with history
    const content = params.messages
      ? this.buildContent(params.messages, params.prompt)
      : params.prompt;
    
    // Send prompt (non-blocking)
    await this.client.message.prompt({
      path: { session_id: sessionId },
      body: { content },
    });
    
    // Subscribe to SSE events
    const events = await this.client.event.subscribe();
    
    for await (const event of events.stream) {
      // Filter to our session
      if (event.properties?.sessionId !== sessionId) continue;
      
      const agentEvent = await this.convertEvent(event, params.onToolCall);
      if (agentEvent) {
        params.onEvent?.(agentEvent);
        yield agentEvent;
        
        if (agentEvent.type === 'done') break;
      }
    }
  }
  
  getCapabilities(): HarnessCapabilities {
    return {
      supportsSessionResume: true,
      supportsSessionFork: true,
      supportsSubagents: true,
      supportsStructuredOutput: true,
      supportsMcp: true,
      builtInTools: [
        'bash', 'edit', 'write', 'read', 'grep', 'glob', 
        'patch', 'skill', 'todowrite', 'todoread', 'webfetch', 
        'question', 'lsp'
      ],
    };
  }
  
  private async createSession(): Promise<string> {
    const session = await this.client.session.create({
      body: { title: 'Remy Session' }
    });
    return session.id;
  }
  
  private buildContent(
    messages: AgentRunParams['messages'],
    prompt: string
  ): string {
    let result = messages?.map(m => {
      const content = typeof m.content === 'string'
        ? m.content
        : JSON.stringify(m.content);
      return `${m.role}: ${content}`;
    }).join('\n\n') ?? '';
    
    if (result) result += '\n\n';
    result += `user: ${prompt}`;
    
    return result;
  }
  
  private async convertEvent(
    event: any,
    onToolCall?: AgentRunParams['onToolCall']
  ): Promise<AgentEvent | null> {
    const timestamp = Date.now();
    
    switch (event.type) {
      case 'message.delta':
        return {
          type: 'text',
          content: event.properties.content,
          isPartial: true,
          timestamp,
          raw: event,
        };
        
      case 'tool.execute.before':
        // Approval check
        if (onToolCall) {
          const decision = await onToolCall({
            id: event.properties.id,
            name: event.properties.tool,
            args: event.properties.args,
          });
          
          if (!decision.allow) {
            // Note: Actual denial mechanism depends on OpenCode's API
            return {
              type: 'error',
              error: new Error(`Tool denied: ${(decision as any).reason}`),
              timestamp,
            };
          }
        }
        
        return {
          type: 'tool_call',
          toolCallId: event.properties.id,
          toolName: event.properties.tool,
          toolArgs: event.properties.args,
          timestamp,
          raw: event,
        };
        
      case 'tool.execute.complete':
        return {
          type: 'tool_result',
          toolCallId: event.properties.id,
          toolResult: event.properties.result,
          toolError: event.properties.error,
          timestamp,
          raw: event,
        };
        
      case 'session.idle':
        return { type: 'done', timestamp };
        
      case 'error':
        return {
          type: 'error',
          error: new Error(event.properties.message),
          timestamp,
          raw: event,
        };
        
      default:
        return null;
    }
  }
}
```

---

## 5. Distributed Worker Integration

### The Challenge

All three SDKs have built-in tools that assume local filesystem access. Remy's architecture dispatches tools to remote workers.

### Solution: Worker-Dispatched Tool Definitions

Tools are defined with `execute` functions that dispatch to workers:

**File: `packages/app/src/agent/worker-tools.ts`** (updated)

```typescript
import type { ToolDefinition } from '@remy/agent-harness';
import { getOnlineWorkers } from '../registry/workers';
import { executeOnWorker } from '../mcp/executor';

/**
 * Creates tool definitions that dispatch to distributed workers
 * These tools work with ANY harness implementation
 */
export async function createWorkerTools(): Promise<ToolDefinition[]> {
  const tools: ToolDefinition[] = [];
  const workers = await getOnlineWorkers();
  
  for (const worker of workers) {
    const workerTools = worker.tools ?? [];
    
    for (const workerTool of workerTools) {
      tools.push({
        name: `${worker.id}__${workerTool.name}`,
        description: `[${worker.name ?? worker.id}] ${workerTool.description}`,
        parameters: workerTool.inputSchema as any,
        annotations: workerTool.annotations,
        
        // This execute function dispatches to the worker
        execute: async (args) => {
          const result = await executeOnWorker(
            worker.id,
            workerTool.name,
            args,
            workerTool.annotations?.approvalTimeoutMs ?? 30000
          );
          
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
```

### Harness Configuration for Distributed Workers

```typescript
// When creating a harness, disable built-in tools
const harness = createHarness({
  type: 'claude-code',
  disableBuiltInTools: true,  // Don't use Claude Code's local Read/Write/etc
});

// Tools come from workers
const tools = await createWorkerTools();

// Run with worker-dispatched tools
for await (const event of harness.run({
  prompt: userMessage,
  tools,  // These dispatch to workers
  // ...
})) {
  // Handle events
}
```

---

## 6. Persistence Strategy

### Design Decision: Zero as Source of Truth

All three SDKs have their own persistence:
- **Vercel AI SDK**: None (app-managed)
- **Claude Code SDK**: `~/.claude/sessions/`
- **OpenCode SDK**: SQLite database

**Our approach:** Ignore SDK persistence, use Zero as the single source of truth.

### Integration Pattern

```typescript
// packages/app/src/agent/index.ts

import { createHarness, type AgentEvent } from '@remy/agent-harness';
import { createWorkerTools } from './worker-tools';
import { createMessagePart, updateMessage } from '../db/queries/messages';
import { streamingManager } from '../streaming/manager';

export async function runAgentWithHarness(
  threadId: string,
  assistantMessageId: string,
  prompt: string,
  harnessType: HarnessType = 'vercel'
) {
  const harness = createHarness({ type: harnessType });
  const tools = await createWorkerTools();
  const messages = await loadMessagesFromZero(threadId);
  
  let partIndex = 0;
  let sdkSessionId: string | undefined;
  
  // Start streaming
  streamingManager.startStream(assistantMessageId);
  
  try {
    for await (const event of harness.run({
      prompt,
      messages,
      tools,
      maxSteps: 20,
      onToolCall: async (call) => {
        // Approval logic
        if (requiresApproval(call.name)) {
          return await waitForUserApproval(threadId, call);
        }
        return { allow: true };
      },
    })) {
      // Capture SDK session ID for potential resume
      if (event.type === 'session_init' && event.sdkSessionId) {
        sdkSessionId = event.sdkSessionId;
        await updateThreadSdkSession(threadId, sdkSessionId);
      }
      
      // Persist to Zero
      await persistEventToZero(assistantMessageId, partIndex, event);
      
      // Broadcast to UI
      streamingManager.broadcast(assistantMessageId, event);
      
      if (event.type !== 'done') {
        partIndex++;
      }
    }
    
    // Mark message complete
    await updateMessage(assistantMessageId, { status: 'completed' });
    streamingManager.completeStream(assistantMessageId);
    
  } catch (error) {
    await updateMessage(assistantMessageId, { 
      status: 'error', 
      error: error instanceof Error ? error.message : 'Unknown error' 
    });
    streamingManager.errorStream(assistantMessageId, error);
    throw error;
  }
}

async function persistEventToZero(
  messageId: string, 
  partIndex: number, 
  event: AgentEvent
) {
  switch (event.type) {
    case 'text':
      await createMessagePart({
        messageId,
        partIndex,
        type: 'text',
        content: event.content,
        status: event.isPartial ? 'streaming' : 'completed',
      });
      break;
      
    case 'tool_call':
      await createMessagePart({
        messageId,
        partIndex,
        type: 'tool_call',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        toolArguments: event.toolArgs,
        status: 'pending',
      });
      break;
      
    case 'tool_result':
      await updateMessagePart(event.toolCallId!, {
        toolResult: event.toolResult,
        toolError: event.toolError,
        status: event.toolError ? 'error' : 'completed',
      });
      break;
  }
}
```

### SDK Session as Cache (Optional Optimization)

For Claude Code SDK and OpenCode SDK, we can use their session management as a performance optimization while keeping Zero as truth:

```typescript
async function runWithSessionCache(threadId: string, prompt: string) {
  const thread = await getThread(threadId);
  
  // Try to use cached SDK session
  if (thread.sdk_session_id) {
    try {
      const harness = createHarness({ type: 'claude-code' });
      for await (const event of harness.run({
        prompt,
        sessionId: thread.sdk_session_id,  // Resume from SDK session
        tools: await createWorkerTools(),
      })) {
        await persistEventToZero(/* ... */);
      }
      return;
    } catch (e) {
      console.log('SDK session expired, rebuilding from Zero');
    }
  }
  
  // Fall back to rebuilding from Zero
  const messages = await loadMessagesFromZero(threadId);
  const harness = createHarness({ type: 'claude-code' });
  
  for await (const event of harness.run({
    prompt,
    messages,  // Rebuilt from Zero
    tools: await createWorkerTools(),
  })) {
    if (event.type === 'session_init') {
      // Cache new SDK session ID
      await updateThread(threadId, { sdk_session_id: event.sdkSessionId });
    }
    await persistEventToZero(/* ... */);
  }
}
```

---

## 7. Implementation Plan

### Phase 1: Core Abstraction (3-4 days)

**Objective:** Create the `@remy/agent-harness` package with types and factory.

**Tasks:**
1. Create package structure: `packages/agent-harness/`
2. Define core types: `AgentHarness`, `AgentEvent`, `ToolDefinition`, etc.
3. Implement factory function: `createHarness()`
4. Create utility functions: `jsonSchemaToZod()`, message conversion
5. Write unit tests for types and utilities

**Exit Criteria:**
- Package compiles and exports types
- Factory function works with mock harness
- Utilities convert schemas correctly

### Phase 2: Vercel Harness (2-3 days)

**Objective:** Wrap existing Vercel AI SDK code as first harness implementation.

**Tasks:**
1. Implement `VercelHarness` class
2. Extract logic from current `packages/app/src/agent/index.ts`
3. Ensure feature parity with current implementation
4. Write integration tests

**Exit Criteria:**
- Vercel harness produces identical events to current implementation
- All existing tests pass
- Can run actual agent conversations

### Phase 3: Claude Code Harness (3-4 days)

**Objective:** Implement Claude Code SDK harness.

**Tasks:**
1. Install `@anthropic-ai/claude-agent-sdk` dependency
2. Implement `ClaudeCodeHarness` class
3. Create MCP tool server for worker tools
4. Implement approval via PreToolUse hook
5. Handle session init/resume
6. Write integration tests

**Exit Criteria:**
- Claude Code harness runs agent conversations
- Tools dispatch to workers correctly
- Approval flow works via hooks
- Session ID captured for potential resume

### Phase 4: OpenCode Harness (3-4 days)

**Objective:** Implement OpenCode SDK harness.

**Tasks:**
1. Install `@opencode-ai/sdk` dependency
2. Implement `OpenCodeHarness` class
3. Handle HTTP client setup
4. Implement SSE event subscription
5. Map OpenCode events to AgentEvent
6. Write integration tests

**Exit Criteria:**
- OpenCode harness runs agent conversations
- SSE events convert correctly
- Session management works

### Phase 5: Integration & Testing (3-4 days)

**Objective:** Integrate harness abstraction into Remy app and enable A/B testing.

**Tasks:**
1. Update `packages/app/src/agent/index.ts` to use harness
2. Add harness selection config (env var, per-thread, etc.)
3. Add metrics collection for harness comparison
4. Create A/B testing infrastructure
5. Update documentation
6. End-to-end testing with all three harnesses

**Exit Criteria:**
- App works with all three harnesses
- Can switch harnesses via configuration
- Metrics show harness performance comparison
- Documentation updated

---

## 8. File-by-File Guide

### Files to CREATE

| File | Purpose |
|------|---------|
| `packages/agent-harness/package.json` | Package configuration |
| `packages/agent-harness/tsconfig.json` | TypeScript config |
| `packages/agent-harness/src/index.ts` | Factory and re-exports |
| `packages/agent-harness/src/types.ts` | Core interfaces |
| `packages/agent-harness/src/harnesses/vercel.ts` | Vercel AI SDK harness |
| `packages/agent-harness/src/harnesses/claude-code.ts` | Claude Code SDK harness |
| `packages/agent-harness/src/harnesses/opencode.ts` | OpenCode SDK harness |
| `packages/agent-harness/src/utils/schema.ts` | JSON Schema <-> Zod conversion |
| `packages/agent-harness/src/utils/messages.ts` | Message format utilities |

### Files to MODIFY

| File | Changes |
|------|---------|
| `packages/app/src/agent/index.ts` | Use harness abstraction instead of direct streamText |
| `packages/app/src/agent/worker-tools.ts` | Export ToolDefinition[] instead of AI SDK Tool |
| `packages/app/src/routes/api/threads/$threadId.run.ts` | Add harness type selection |
| `packages/app/src/store/zero-schema.ts` | Add `sdk_session_id` column to threads (optional) |
| `packages/app/package.json` | Add `@remy/agent-harness` dependency |
| `pnpm-workspace.yaml` | Add agent-harness package (if not using wildcards) |

### Files UNCHANGED

| File | Reason |
|------|--------|
| `packages/app/src/streaming/manager.ts` | Receives events from harness, pattern unchanged |
| `packages/app/src/mcp/executor.ts` | Worker dispatch unchanged |
| `packages/app/src/registry/workers.ts` | Worker management unchanged |
| `packages/app/src/db/queries/*` | Persistence queries unchanged |
| `packages/worker/*` | Worker system unchanged |
| `packages/core/*` | Shared types unchanged |

---

## 9. Risk Assessment

### High Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Claude Code runtime installation fails in CI/CD | Medium | High | Test in CI early; document setup; create Docker image with runtime |
| Tool execution behaves differently across harnesses | Medium | High | Comprehensive integration tests; feature parity testing |
| Performance regression | Low | Medium | Benchmark before/after; A/B test in production |

### Medium Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| SDK API changes break harness | Medium | Medium | Pin versions; monitor changelogs; abstraction isolates changes |
| OpenCode server adds operational complexity | Medium | Medium | Start with Vercel/Claude Code; add OpenCode later |
| Approval flow differs across harnesses | Medium | Medium | Normalize in abstraction layer; test thoroughly |

### Low Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Team unfamiliar with new patterns | Medium | Low | Knowledge sharing; pair programming; documentation |
| Event format inconsistencies | Low | Low | Strong typing; validation in tests |

---

## 10. Appendix: Research Findings

### SDK Documentation Sources

- **Vercel AI SDK**: https://sdk.vercel.ai/docs
- **Claude Code SDK**: https://docs.anthropic.com/en/docs/claude-code-sdk
- **OpenCode SDK**: https://opencode.ai/docs/sdk/
- **OpenCode Server**: https://opencode.ai/docs/server/

### Key Findings from Research

#### Vercel AI SDK
- Mature, well-documented, multi-provider
- Callback-based streaming via `onStepFinish`
- No built-in tools - full control over execution
- No session management - app handles persistence

#### Claude Code SDK
- Single `query()` async generator pattern
- Built-in tools: Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch, Task
- Rich hook system: PreToolUse, PostToolUse, SubagentStart, SubagentStop, etc.
- Session management with resume/fork
- Requires Claude Code runtime installation
- Claude-only (no multi-provider)

#### OpenCode SDK
- Client-server architecture with OpenAPI spec
- Built-in agent hierarchy (Primary/Subagent)
- Comprehensive permission system (allow/ask/deny)
- Native MCP support
- Plugin architecture for extensibility
- Session storage in SQLite
- Requires running separate server process

### Performance Hypothesis

The hypothesis that "Claude Code would perform better than hand-rolled agent loop" is based on:

1. **Training alignment**: Claude Code SDK tools match Claude's training data
2. **Optimized prompting**: SDK includes optimized system prompts
3. **Battle-tested**: Used by Claude Code product at scale
4. **Context management**: Built-in compaction and optimization

This abstraction enables testing this hypothesis empirically via A/B testing.

---

## Related Documents

- [AI SDK Migration Plan](./ai-sdk-migration-plan.md) - Previous migration from OpenCode to AI SDK
- [OpenCode Migration Design](./opencode-migration.md) - Original OpenCode integration design
- [Worker Implementation Plan](./worker-implementation-plan.md) - Distributed worker architecture
- [Design Document](./design.md) - Overall Remy architecture
