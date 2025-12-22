# SSE Streaming Implementation

## Overview

Added streaming support to StreamManager for real-time LLM responses and tool progress updates.

## Changes Made

### 1. Protocol Extensions (`packages/core/src/protocol/client.ts`)

Added new event types for streaming:

```typescript
// Assistant streaming events
interface AssistantStreamingStartEvent {
  type: "assistant.streaming.start";
  threadId: string;
}

interface AssistantStreamingDeltaEvent {
  type: "assistant.streaming.delta";
  threadId: string;
  delta: string; // Content chunk
}

interface AssistantStreamingEndEvent {
  type: "assistant.streaming.end";
  threadId: string;
}

// Tool progress events
interface ToolProgressEvent {
  type: "tool.progress";
  callId: string;
  progress: number; // 0-100
  message?: string;
}
```

Also added corresponding type guards for these events.

### 2. StreamManager Methods (`packages/hub/src/streams/index.ts`)

#### `streamToClients(clientId, threadId, streamIterator)`

Streams LLM response tokens to connected clients as they arrive from Claude's streaming API.

**Features:**

- Sends `assistant.streaming.start` event when streaming begins
- Sends `assistant.streaming.delta` events for each text chunk
- Sends `assistant.streaming.end` event when complete
- Handles client disconnect gracefully (checks `subscription.closed` in loop)
- Handles errors by sending end event with error details

**Usage:**

```typescript
const stream = await anthropic.messages.stream({...});
await streamManager.streamToClients(clientId, threadId, stream);
```

#### `streamToolProgress(clientId, callId, progress, message?)`

Sends progress updates for long-running tool executions.

**Features:**

- Sends `tool.progress` events with progress percentage (0-100)
- Clamps progress values to valid range
- Optional progress message for status updates
- Silently skips if client not connected

**Usage:**

```typescript
streamManager.streamToolProgress(clientId, callId, 50, "Processing...");
```

### 3. Cleanup on Disconnect

The existing `unsubscribe()` method already handles cleanup properly:

1. Sets `subscription.closed = true` (prevents further writes)
2. Clears keepalive interval
3. Closes controller
4. Removes subscription from map

The streaming methods check `subscription.closed` before each write, ensuring they stop immediately when a client disconnects.

### 4. Testing

Created `test-streaming.ts` with tests for:

- ✅ Basic streaming functionality
- ✅ Tool progress updates
- ✅ Client disconnect cleanup (no errors on graceful disconnect)

All tests pass successfully.

## Integration Points

### Agent Runner Integration

To use streaming in the agent runner:

```typescript
const stream = await this.client.messages.stream({
  model: this.config.model,
  max_tokens: this.config.maxTokens,
  system: this.config.systemPrompt,
  messages,
  tools,
});

// Stream to client
await streamManager.streamToClients(clientId, threadId, stream);
```

### Tool Execution Integration

For long-running tools:

```typescript
async function executeLongRunningTool(clientId: string, callId: string) {
  streamManager.streamToolProgress(clientId, callId, 0, "Starting...");

  // Do work...
  streamManager.streamToolProgress(clientId, callId, 50, "Halfway...");

  // More work...
  streamManager.streamToolProgress(clientId, callId, 100, "Complete!");
}
```

## API Guarantees

1. **No writes to closed connections**: All streaming methods check `subscription.closed`
2. **Graceful disconnect handling**: Streaming stops immediately on disconnect without errors
3. **Type safety**: All events are properly typed in the protocol
4. **Progress validation**: Progress values are clamped to 0-100 range

## Next Steps

The streaming infrastructure is now ready. To complete the feature:

1. Update `AgentRunner` to use `messages.stream()` instead of `messages.create()`
2. Wire up `streamManager.streamToClients()` in the agent loop
3. Update workers to call `streamToolProgress()` for long-running tools
4. Update client UI to handle streaming events
