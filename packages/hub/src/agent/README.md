# Agent Module

The agent module provides LLM orchestration with tool execution for the Remy PACS hub.

## Overview

- **AgentRunner**: Main class that orchestrates conversations using Anthropic's Claude
- **Tool Utilities**: Functions for aggregating tools from workers and routing tool calls

## Quick Start

```typescript
import { createDatabase } from '@remy/hub/db'
import { AgentRunner } from '@remy/hub'

const db = await createDatabase() // undefined = in-memory
const runner = new AgentRunner(db, {
  apiKey: process.env.ANTHROPIC_API_KEY!,
  model: 'claude-haiku-4-5-20251001',
})

// Run agent for a thread
const response = await runner.run('thread_123', 'What's on my calendar today?')
console.log(response)
```

## AgentRunner API

### `run(threadId: string, userMessage: string): Promise<string>`

Start or continue a conversation with a new user message.

- Stores user message in thread
- Executes agent loop with tool calling
- Returns final assistant response

### `continue(threadId: string): Promise<string>`

Continue an existing conversation without adding a new user message.

- Useful for resuming after tool execution
- Returns final assistant response

### `cancel(): void`

Cancel the current agent execution.

- Sets flag to stop at next safe point
- Throws error if cancellation succeeds

## Tool Utilities

### `getAvailableTools(db: Database): Promise<AnthropicTool[]>`

Aggregates all tools from online workers and converts them to Anthropic-compatible format.

### `routeToolCall(db: Database, toolName: string): Promise<Worker | null>`

Finds an online worker that can execute the requested tool.

### `findWorkerForTool(db: Database, toolName: string): Promise<Worker | null>`

Alias for `routeToolCall` for clarity in different contexts.

### `requiresApproval(tool: ToolDefinition): boolean`

Checks if a tool requires user approval based on its annotations (e.g., destructiveHint).

### `getToolFromWorker(worker: Worker, toolName: string): ToolDefinition | null`

Extracts a specific tool definition from a worker's tool list.

## Agent Loop

The agent loop follows this pattern:

1. **Build History**: Load conversation messages from thread
2. **Aggregate Tools**: Collect available tools from online workers
3. **Call LLM**: Send conversation + tools to Claude
4. **Process Response**:
   - If `end_turn`: Store assistant message, return response
   - If `tool_use`: Route tools to workers, collect results, continue loop
   - If `max_tokens`: Throw error
5. **Repeat**: Continue until conversation completes or max iterations reached

## Configuration

```typescript
interface AgentConfig {
  apiKey: string; // Anthropic API key (required)
  model?: string; // Model ID (default: claude-haiku-4-5-20251001)
  maxTokens?: number; // Max tokens per response (default: 4096)
  systemPrompt?: string; // System prompt (default: helpful assistant)
}
```

## Error Handling

The runner handles several error cases:

- **No worker available**: Returns error to LLM as tool result
- **Tool execution error**: Returns error message as tool result
- **Max tokens**: Throws error
- **Cancellation**: Throws error
- **Max iterations**: Throws error (safety limit: 25 loops)

## TODO

- [ ] Implement actual worker protocol integration for tool execution
- [ ] Add approval flow integration for destructive tools
- [ ] Add streaming support for real-time responses
- [ ] Add telemetry/logging for debugging
- [ ] Add retry logic for transient failures
- [ ] Add context window management for long conversations
