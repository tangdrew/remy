# Remy Web Client Design

> See also: [Main Design Document](./design.md) for overall Remy architecture

A TanStack Start web application for the Remy hub server, using LiveStore for state management and AI SDK 6 for chat UI.

## Overview

The web client provides a full personal assistant UI with:
- Thread management and conversation history
- Real-time AI chat with streaming responses
- Tool calling with generative UI components
- Tool approval workflows
- Worker status monitoring
- Schedule management

## Technology Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| Framework | TanStack Start | SSR-capable SPA with server functions |
| Routing | TanStack Router | Type-safe file-based routing |
| State | LiveStore + @livestore/react | Event-sourced reactive state with sync |
| Sync | @remy/livestore-sync-durable | Durable stream sync with hub |
| AI Chat | AI SDK 6 useChat | Streaming chat with tool support |
| UI | shadcn/ui + Tailwind CSS | Accessible component library |

## Architecture: Dual-Channel Approach

The web client uses two separate channels for different concerns:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Web Client (TanStack Start)                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Server Functions                                                           │
│   ┌────────────────────────────────┐  ┌──────────────────────────────────┐  │
│   │         /api/chat              │  │         /api/events              │  │
│   │                                │  │                                  │  │
│   │  Transforms Hub SSE events     │  │  Pass-through proxy for          │  │
│   │  to AI SDK stream protocol     │  │  non-chat hub events             │  │
│   │                                │  │                                  │  │
│   │  Handles:                      │  │  Handles:                        │  │
│   │  • Text streaming              │  │  • thread.created                │  │
│   │  • Tool calls/results          │  │  • worker.status                 │  │
│   │  • Reasoning parts             │  │  • message (complete)            │  │
│   │  • Approval requests           │  │  • thread.completed              │  │
│   │  • Errors                      │  │  • tool.progress                 │  │
│   └────────────────────────────────┘  └──────────────────────────────────┘  │
│              │                                      │                        │
│   Browser    │                                      │                        │
│   ┌──────────▼──────────────────┐   ┌──────────────▼───────────────────────┐│
│   │      AI SDK useChat         │   │         useHubEvents()              ││
│   │                             │   │                                      ││
│   │  • Streaming text render    │   │  • Commits events to LiveStore      ││
│   │  • Tool UI components       │   │  • Worker status updates            ││
│   │  • Message parts API        │   │  • Thread lifecycle                 ││
│   │  • Generative UI            │   │  • Tool progress tracking           ││
│   │  • addToolApprovalResponse  │   │                                      ││
│   └─────────────────────────────┘   └──────────────────────────────────────┘│
│              │                                      │                        │
│              └──────────────┬───────────────────────┘                        │
│                             ▼                                                │
│                  ┌─────────────────────┐                                     │
│                  │     LiveStore       │                                     │
│                  │   (OPFS + Sync)     │                                     │
│                  │                     │                                     │
│                  │  • Threads          │                                     │
│                  │  • Messages         │                                     │
│                  │  • Workers          │                                     │
│                  │  • Approvals        │                                     │
│                  └─────────────────────┘                                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Why Dual-Channel?

1. **AI SDK Protocol Compatibility**: `useChat` expects the AI SDK stream protocol format. The hub's native SSE events need transformation.

2. **Separation of Concerns**: Chat streaming is ephemeral and high-frequency. Persistence events should go through LiveStore for proper event-sourcing.

3. **Server-side Credentials**: The hub requires authentication. Server functions keep credentials secure.

---

## Protocol Translation

### Hub Protocol vs AI SDK Protocol

Both use Server-Sent Events but with different formats:

| Aspect | Hub Protocol | AI SDK Protocol |
|--------|--------------|-----------------|
| Event naming | `event: assistant.streaming.delta` | `data: {"type":"text-delta",...}` |
| Required header | None | `x-vercel-ai-ui-message-stream: v1` |
| Termination | Stream closes | `data: [DONE]` marker |

### Event Mapping

#### Fully Compatible Events

| Hub Event | AI SDK Events | Notes |
|-----------|---------------|-------|
| `assistant.streaming.start` | `start` + `text-start` | Generate messageId, textBlockId |
| `assistant.streaming.delta` | `text-delta` | Direct mapping |
| `assistant.streaming.end` | `text-end` + `finish` | Two events needed |
| `tool.calling` | `tool-input-start` + `tool-input-available` | Hub sends complete args |
| `tool.result` | `tool-output-available` | Direct mapping |
| `error` | `error` | Direct mapping |

#### New Events to Add to Hub

| New Hub Event | AI SDK Event | Purpose |
|---------------|--------------|---------|
| `reasoning.start` | `reasoning-start` | Chain-of-thought from o1/Claude |
| `reasoning.delta` | `reasoning-delta` | Reasoning content chunks |
| `reasoning.end` | `reasoning-end` | End of reasoning block |
| `source.url` | `source-url` | Web source citations |
| `source.document` | `source-document` | Document citations |
| `approval.required` | `tool-approval-requested` | AI SDK approval flow |
| `step.start` | `start-step` | Multi-step boundaries |
| `step.finish` | `finish-step` | Step completion |

#### Hub-Only Events (Not Translated)

These events go through the `/api/events` channel to LiveStore:

| Hub Event | Purpose |
|-----------|---------|
| `thread.created` | New thread notification |
| `thread.completed` | Thread finished |
| `thread.cancelled` | Thread cancelled |
| `message` | Complete message for persistence |
| `worker.status` | Worker registry updates |
| `tool.progress` | Progress percentage |

---

## Hub Protocol Extensions

To achieve full AI SDK compatibility, the hub protocol needs these additions:

### 1. Reasoning Support

```typescript
// packages/core/src/protocol/client.ts

/**
 * Event sent when reasoning/chain-of-thought starts
 */
export interface ReasoningStartEvent {
  type: 'reasoning.start'
  threadId: string
  reasoningId: string
}

/**
 * Event sent for each chunk of reasoning content
 */
export interface ReasoningDeltaEvent {
  type: 'reasoning.delta'
  threadId: string
  reasoningId: string
  delta: string
}

/**
 * Event sent when reasoning completes
 */
export interface ReasoningEndEvent {
  type: 'reasoning.end'
  threadId: string
  reasoningId: string
}
```

### 2. Source Citations

```typescript
/**
 * Event sent for URL source citations
 */
export interface SourceUrlEvent {
  type: 'source.url'
  threadId: string
  sourceId: string
  url: string
  title?: string
}

/**
 * Event sent for document source citations
 */
export interface SourceDocumentEvent {
  type: 'source.document'
  threadId: string
  sourceId: string
  documentId: string
  title?: string
  mediaType?: string
}
```

### 3. AI SDK Compatible Approval Flow

The key insight: AI SDK's `addToolApprovalResponse` sends the approval decision back to the same stream, which then continues execution. We need to bridge this with the hub's approval system.

```typescript
/**
 * Event sent when tool requires approval (AI SDK compatible)
 * This replaces approval.requested for the chat channel
 */
export interface ToolApprovalRequestedEvent {
  type: 'tool.approval.requested'
  threadId: string
  toolCallId: string
  toolName: string
  input: unknown
  approval: {
    id: string        // Maps to hub's approval.id
    expiresAt: string // ISO timestamp
  }
}

/**
 * Command to resolve a tool approval (AI SDK compatible)
 * Client sends this, hub resolves the pending approval
 */
export interface ToolApprovalResolveCommand {
  type: 'tool.approval.resolve'
  approvalId: string
  approved: boolean
}
```

### 4. Step Markers for Multi-Step

```typescript
/**
 * Event marking the start of a step (one LLM call)
 */
export interface StepStartEvent {
  type: 'step.start'
  threadId: string
  stepIndex: number
}

/**
 * Event marking the end of a step
 */
export interface StepFinishEvent {
  type: 'step.finish'
  threadId: string
  stepIndex: number
  finishReason: string
}
```

---

## Approval Flow Integration

### Current Hub Flow

```
1. Tool with needsApproval triggers
2. Hub creates Approval record in DB
3. Hub sends approval.requested to client via SSE
4. Client shows modal, user decides
5. Client sends approval.resolve command
6. Hub resolves promise, tool executes
7. Hub sends tool.result
```

### AI SDK Expected Flow

```
1. Tool with needsApproval triggers
2. Server sends tool-approval-requested stream part
3. Part includes approval.id in tool part state
4. Client renders approval UI from message.parts
5. Client calls addToolApprovalResponse({ id, approved })
6. This sends data back through the same stream/transport
7. Server receives, tool executes, sends tool-output-available
```

### Bridged Flow

To make these compatible, the web server acts as a bridge:

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Web Client    │     │  TanStack Start │     │   Hub Server    │
│   (Browser)     │     │   Server Fn     │     │                 │
└────────┬────────┘     └────────┬────────┘     └────────┬────────┘
         │                       │                        │
         │ POST /api/chat        │                        │
         │ {message}             │                        │
         │──────────────────────>│                        │
         │                       │ POST /commands         │
         │                       │ {message.send}         │
         │                       │───────────────────────>│
         │                       │                        │
         │                       │ Connect SSE /events    │
         │                       │<───────────────────────│
         │                       │                        │
         │                       │ approval.requested     │
         │                       │<───────────────────────│
         │                       │                        │
         │ (Transforms to AI SDK)│                        │
         │ tool-approval-requested│                       │
         │<──────────────────────│                        │
         │                       │                        │
         │ (User clicks Approve) │                        │
         │ addToolApprovalResponse│                       │
         │──────────────────────>│                        │
         │                       │ POST /commands         │
         │                       │ {approval.resolve}     │
         │                       │───────────────────────>│
         │                       │                        │
         │                       │ tool.result            │
         │                       │<───────────────────────│
         │                       │                        │
         │ tool-output-available │                        │
         │<──────────────────────│                        │
         │                       │                        │
```

### Implementation

```typescript
// packages/web/src/routes/api/chat.ts

export const Route = createAPIFileRoute('/api/chat')({
  POST: async ({ request }) => {
    const body = await request.json()
    
    // Check if this is an approval response
    if (body.toolApprovalResponse) {
      // Forward to hub as approval.resolve command
      await fetch(`${HUB_URL}/clients/${CLIENT_ID}/commands`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Client-Secret': CLIENT_SECRET 
        },
        body: JSON.stringify({
          type: 'approval.resolve',
          approvalId: body.toolApprovalResponse.id,
          decision: body.toolApprovalResponse.approved ? 'approved' : 'denied',
        }),
      })
      
      // Don't return new stream - the existing stream will continue
      return new Response(null, { status: 204 })
    }
    
    // Regular message send
    const { threadId, content } = body
    
    // Send command to hub
    await fetch(`${HUB_URL}/clients/${CLIENT_ID}/commands`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'X-Client-Secret': CLIENT_SECRET 
      },
      body: JSON.stringify({ type: 'message.send', threadId, content }),
    })
    
    // Connect to hub's SSE and transform
    const hubSSE = await fetch(`${HUB_URL}/clients/${CLIENT_ID}/events`, {
      headers: { 
        'Accept': 'text/event-stream',
        'X-Client-Secret': CLIENT_SECRET 
      },
    })
    
    const aiSdkStream = createHubToAISDKStream(hubSSE.body!)
    
    return new Response(aiSdkStream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'x-vercel-ai-ui-message-stream': 'v1',
      },
    })
  },
})
```

---

## Stream Transformer Implementation

```typescript
// packages/web/src/lib/hub-to-aisdk-transform.ts

import type { ClientEvent } from '@remy/core/protocol'

interface AISDKStreamPart {
  type: string
  [key: string]: unknown
}

/**
 * Stateful transformer for Hub SSE → AI SDK stream protocol
 */
export class HubToAISDKTransformer {
  private messageId: string | null = null
  private textBlockId: string | null = null
  private reasoningBlockId: string | null = null
  private stepIndex = 0

  /**
   * Transform a Hub event to AI SDK stream parts
   * Returns array because some hub events map to multiple AI SDK events
   */
  transform(event: ClientEvent): AISDKStreamPart[] {
    switch (event.type) {
      // ═══════════════════════════════════════════════════════════
      // TEXT STREAMING
      // ═══════════════════════════════════════════════════════════
      
      case 'assistant.streaming.start':
        this.messageId = `msg_${event.threadId}_${Date.now()}`
        this.textBlockId = `text_${Date.now()}`
        return [
          { type: 'start', messageId: this.messageId },
          { type: 'text-start', id: this.textBlockId },
        ]

      case 'assistant.streaming.delta':
        if (!this.textBlockId) {
          // Late join scenario
          this.messageId = `msg_${event.threadId}_${Date.now()}`
          this.textBlockId = `text_${Date.now()}`
          return [
            { type: 'start', messageId: this.messageId },
            { type: 'text-start', id: this.textBlockId },
            { type: 'text-delta', id: this.textBlockId, delta: event.delta },
          ]
        }
        return [
          { type: 'text-delta', id: this.textBlockId, delta: event.delta },
        ]

      case 'assistant.streaming.end':
        const endParts: AISDKStreamPart[] = []
        if (this.textBlockId) {
          endParts.push({ type: 'text-end', id: this.textBlockId })
        }
        endParts.push({ type: 'finish' })
        this.reset()
        return endParts

      // ═══════════════════════════════════════════════════════════
      // REASONING (Chain of Thought)
      // ═══════════════════════════════════════════════════════════

      case 'reasoning.start':
        this.reasoningBlockId = event.reasoningId
        return [
          { type: 'reasoning-start', id: this.reasoningBlockId },
        ]

      case 'reasoning.delta':
        return [
          { type: 'reasoning-delta', id: this.reasoningBlockId, delta: event.delta },
        ]

      case 'reasoning.end':
        const reasoningEnd = [
          { type: 'reasoning-end', id: this.reasoningBlockId },
        ]
        this.reasoningBlockId = null
        return reasoningEnd

      // ═══════════════════════════════════════════════════════════
      // TOOL CALLING
      // ═══════════════════════════════════════════════════════════

      case 'tool.calling':
        // Hub sends complete args at once
        // AI SDK expects streaming but we can send start+available together
        return [
          {
            type: 'tool-input-start',
            toolCallId: event.callId,
            toolName: event.tool,
          },
          {
            type: 'tool-input-available',
            toolCallId: event.callId,
            toolName: event.tool,
            input: event.arguments,
          },
        ]

      case 'tool.result':
        if (event.error) {
          return [
            {
              type: 'tool-output-error',
              toolCallId: event.callId,
              errorText: typeof event.error === 'string' 
                ? event.error 
                : event.error.message || 'Tool execution failed',
            },
          ]
        }
        return [
          {
            type: 'tool-output-available',
            toolCallId: event.callId,
            output: event.result,
          },
        ]

      // ═══════════════════════════════════════════════════════════
      // TOOL APPROVAL (AI SDK Compatible)
      // ═══════════════════════════════════════════════════════════

      case 'tool.approval.requested':
        // AI SDK expects approval info in the tool-input-available part
        return [
          {
            type: 'tool-input-start',
            toolCallId: event.toolCallId,
            toolName: event.toolName,
          },
          {
            type: 'tool-input-available',
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            input: event.input,
            // AI SDK reads approval from here
            approval: {
              id: event.approval.id,
            },
          },
        ]

      // ═══════════════════════════════════════════════════════════
      // SOURCES & CITATIONS
      // ═══════════════════════════════════════════════════════════

      case 'source.url':
        return [
          {
            type: 'source-url',
            sourceId: event.sourceId,
            url: event.url,
            title: event.title,
          },
        ]

      case 'source.document':
        return [
          {
            type: 'source-document',
            sourceId: event.sourceId,
            mediaType: event.mediaType,
            title: event.title,
          },
        ]

      // ═══════════════════════════════════════════════════════════
      // STEP BOUNDARIES (Multi-step)
      // ═══════════════════════════════════════════════════════════

      case 'step.start':
        this.stepIndex = event.stepIndex
        return [{ type: 'start-step' }]

      case 'step.finish':
        return [{ type: 'finish-step' }]

      // ═══════════════════════════════════════════════════════════
      // ERRORS
      // ═══════════════════════════════════════════════════════════

      case 'error':
        return [
          { type: 'error', errorText: event.message },
        ]

      // ═══════════════════════════════════════════════════════════
      // EVENTS NOT TRANSLATED (Go through /api/events → LiveStore)
      // ═══════════════════════════════════════════════════════════

      case 'thread.created':
      case 'thread.completed':
      case 'thread.cancelled':
      case 'message':
      case 'worker.status':
      case 'tool.progress':
      case 'approval.requested': // Legacy - use tool.approval.requested
        return []

      default:
        return []
    }
  }

  private reset(): void {
    this.messageId = null
    this.textBlockId = null
    this.reasoningBlockId = null
    this.stepIndex = 0
  }
}

/**
 * Create a TransformStream that converts Hub SSE to AI SDK format
 */
export function createHubToAISDKStream(
  hubStream: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const transformer = new HubToAISDKTransformer()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  let buffer = ''

  return hubStream.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true })

        // Parse SSE events from buffer
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        let currentEvent: { event?: string; data?: string } = {}

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent.event = line.slice(6).trim()
          } else if (line.startsWith('data:')) {
            currentEvent.data = line.slice(5).trim()
          } else if (line === '' && currentEvent.data) {
            try {
              const hubEvent = JSON.parse(currentEvent.data) as ClientEvent
              const aiSdkParts = transformer.transform(hubEvent)

              for (const part of aiSdkParts) {
                const sseData = `data: ${JSON.stringify(part)}\n\n`
                controller.enqueue(encoder.encode(sseData))
              }
            } catch {
              // Skip malformed events
            }
            currentEvent = {}
          }
        }
      },

      flush(controller) {
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      },
    })
  )
}
```

---

## LiveStore Integration

### Chat View: Merging LiveStore + AI SDK

```typescript
// packages/web/src/components/chat/ChatView.tsx

import { useChat } from '@ai-sdk/react'
import { useStore } from '@livestore/react'
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import { useMemo, useState } from 'react'
import { tables, events } from '@remy/hub/db'

export function ChatView({ threadId }: { threadId: string }) {
  const { store } = useStore()
  const [input, setInput] = useState('')

  // LiveStore: Persisted message history
  const persistedMessages = store.useQuery(
    tables.messages.query
      .where({ thread_id: threadId })
      .orderBy('created_at', 'asc')
  )

  // AI SDK: Streaming state for current interaction
  const {
    messages: streamingMessages,
    sendMessage,
    addToolApprovalResponse,
    status,
    stop,
  } = useChat({
    id: threadId,
    transport: new DefaultChatTransport({ api: '/api/chat' }),
    initialMessages: [], // Start fresh - LiveStore has history
    
    // Auto-continue after approvals
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,

    onFinish: ({ message }) => {
      // Persist completed assistant message to LiveStore
      store.commit(
        events.messageCreated({
          id: message.id,
          threadId,
          role: 'assistant',
          content: extractTextContent(message.parts),
          createdAt: new Date(),
        })
      )
    },
  })

  // Merge: Persisted history + current streaming
  const allMessages = useMemo(() => {
    const history = persistedMessages.map(row => ({
      id: row.id,
      role: row.role as 'user' | 'assistant',
      parts: [{ type: 'text' as const, text: row.content }],
    }))

    // Filter streaming messages that aren't persisted yet
    const newStreaming = streamingMessages.filter(
      sm => !persistedMessages.some(pm => pm.id === sm.id)
    )

    return [...history, ...newStreaming]
  }, [persistedMessages, streamingMessages])

  const handleSend = (text: string) => {
    // Optimistically persist user message
    const userMsgId = `msg_${Date.now()}`
    store.commit(
      events.messageCreated({
        id: userMsgId,
        threadId,
        role: 'user',
        content: text,
        createdAt: new Date(),
      })
    )
    
    // Trigger AI response
    sendMessage({ text })
  }

  return (
    <div className="flex flex-col h-full">
      <MessageList
        messages={allMessages}
        isStreaming={status === 'streaming'}
        onApprove={(approvalId) => addToolApprovalResponse({ id: approvalId, approved: true })}
        onDeny={(approvalId) => addToolApprovalResponse({ id: approvalId, approved: false })}
      />
      <ChatInput
        value={input}
        onChange={setInput}
        onSend={() => {
          if (input.trim()) {
            handleSend(input)
            setInput('')
          }
        }}
        onStop={stop}
        disabled={status !== 'ready'}
        isStreaming={status === 'streaming'}
      />
    </div>
  )
}

function extractTextContent(parts: Array<{ type: string; text?: string }>): string {
  return parts
    .filter(p => p.type === 'text' && p.text)
    .map(p => p.text)
    .join('')
}
```

---

## Hub Events Hook (Non-Chat Channel)

```typescript
// packages/web/src/hooks/useHubEvents.ts

import { useEffect } from 'react'
import { useStore } from '@livestore/react'
import { events } from '@remy/hub/db'
import type { ClientEvent } from '@remy/core/protocol'

/**
 * Subscribe to hub events that aren't part of the chat stream.
 * These events update LiveStore for persistence and reactivity.
 */
export function useHubEvents(clientId: string) {
  const { store } = useStore()

  useEffect(() => {
    const eventSource = new EventSource(`/api/events?clientId=${clientId}`)

    const handlers: Record<string, (e: MessageEvent) => void> = {
      'thread.created': (e) => {
        const event = JSON.parse(e.data)
        store.commit(
          events.threadCreated({
            id: event.thread.id,
            title: event.thread.title,
            status: event.thread.status,
            createdAt: new Date(event.thread.createdAt),
            updatedAt: new Date(event.thread.updatedAt),
          })
        )
      },

      'message': (e) => {
        const event = JSON.parse(e.data)
        // Persist complete message (for messages we didn't send)
        store.commit(
          events.messageCreated({
            id: event.message.id,
            threadId: event.message.threadId,
            role: event.message.role,
            content: event.message.content,
            createdAt: new Date(event.message.createdAt),
          })
        )
      },

      'worker.status': (e) => {
        const event = JSON.parse(e.data)
        for (const worker of event.workers) {
          store.commit(
            events.workerUpdated({
              id: worker.id,
              name: worker.name,
              status: worker.status,
              lastHeartbeat: worker.lastHeartbeat
                ? new Date(worker.lastHeartbeat)
                : null,
            })
          )
        }
      },

      'thread.completed': (e) => {
        const event = JSON.parse(e.data)
        store.commit(
          events.threadUpdated({
            id: event.threadId,
            status: 'completed',
            updatedAt: new Date(),
          })
        )
      },

      'tool.progress': (e) => {
        const event = JSON.parse(e.data)
        // Store in ephemeral state or separate progress table
        store.commit(
          events.toolProgressUpdated({
            callId: event.callId,
            progress: event.progress,
            message: event.message,
          })
        )
      },
    }

    // Register all handlers
    for (const [eventType, handler] of Object.entries(handlers)) {
      eventSource.addEventListener(eventType, handler)
    }

    return () => eventSource.close()
  }, [clientId, store])
}
```

---

## Package Structure

```
packages/web/
├── src/
│   ├── routes/
│   │   ├── __root.tsx           # Root layout with providers
│   │   ├── index.tsx            # Dashboard
│   │   ├── threads/
│   │   │   ├── index.tsx        # Thread list
│   │   │   └── $threadId.tsx    # Chat view
│   │   ├── workers/
│   │   │   └── index.tsx        # Worker management
│   │   ├── schedules/
│   │   │   └── index.tsx        # Schedule management
│   │   └── api/
│   │       ├── chat.ts          # AI SDK chat endpoint
│   │       └── events.ts        # Hub events proxy
│   │
│   ├── components/
│   │   ├── chat/
│   │   │   ├── ChatView.tsx
│   │   │   ├── MessageList.tsx
│   │   │   ├── MessageParts.tsx # Renders all part types
│   │   │   ├── ChatInput.tsx
│   │   │   └── StreamingIndicator.tsx
│   │   ├── tools/               # Generative UI components
│   │   │   ├── ToolApproval.tsx
│   │   │   ├── FilePreview.tsx
│   │   │   ├── CodeBlock.tsx
│   │   │   ├── DiffView.tsx
│   │   │   └── ToolProgress.tsx
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   └── Header.tsx
│   │   ├── threads/
│   │   │   ├── ThreadList.tsx
│   │   │   └── ThreadItem.tsx
│   │   ├── workers/
│   │   │   └── WorkerCard.tsx
│   │   └── ui/                  # shadcn components
│   │
│   ├── hooks/
│   │   ├── useHubEvents.ts      # Non-chat event subscription
│   │   ├── useThreads.ts        # LiveStore thread queries
│   │   ├── useWorkers.ts        # LiveStore worker queries
│   │   └── useToolProgress.ts   # Tool progress tracking
│   │
│   ├── lib/
│   │   ├── hub-to-aisdk-transform.ts  # Stream transformer
│   │   ├── auth.ts                     # Auth context
│   │   └── utils.ts
│   │
│   ├── store/
│   │   ├── index.tsx            # LiveStore provider
│   │   └── queries.ts           # Reusable queries
│   │
│   └── main.tsx
│
├── package.json
├── vite.config.ts
├── tailwind.config.ts
└── tsconfig.json
```

---

## Implementation Plan

### Phase 1: Foundation (Week 1)

1. **Scaffold Project**
   ```bash
   npx create-tanstack@latest packages/web --template start-basic
   ```

2. **Core Setup**
   - [ ] Add dependencies (LiveStore, AI SDK, Tailwind, shadcn)
   - [ ] Configure TanStack Router with file-based routes
   - [ ] Set up LiveStore provider with sync backend
   - [ ] Create basic layout (Sidebar, Header)

3. **Server Functions**
   - [ ] `/api/events` - Hub SSE proxy
   - [ ] `/api/chat` - Stub for AI SDK transport

### Phase 2: Hub Protocol Extensions (Week 1-2)

1. **Update @remy/core Protocol**
   - [ ] Add reasoning events (start/delta/end)
   - [ ] Add source events (url/document)
   - [ ] Add tool.approval.requested event
   - [ ] Add step events (start/finish)
   - [ ] Update ClientEvent union type

2. **Update Hub Agent**
   - [ ] Emit reasoning events when model supports it
   - [ ] Emit step boundary events
   - [ ] Switch from approval.requested to tool.approval.requested
   - [ ] Add source event emission

### Phase 3: Stream Transformer (Week 2)

1. **Build Transformer**
   - [ ] Implement HubToAISDKTransformer class
   - [ ] Handle all event type mappings
   - [ ] Create TransformStream wrapper
   - [ ] Add comprehensive tests

2. **Wire Up /api/chat**
   - [ ] Connect to hub SSE
   - [ ] Apply transformer
   - [ ] Handle approval command passthrough
   - [ ] Test with useChat

### Phase 4: Chat UI (Week 2-3)

1. **Message Rendering**
   - [ ] MessageList component
   - [ ] MessageParts component with all part types
   - [ ] Streaming indicators
   - [ ] ChatInput with attachment support

2. **Tool UI Components**
   - [ ] ToolApproval component
   - [ ] FilePreview component
   - [ ] CodeBlock with syntax highlighting
   - [ ] DiffView component
   - [ ] ToolProgress indicator

3. **Chat Integration**
   - [ ] ChatView with LiveStore + useChat merge
   - [ ] Auto-scroll behavior
   - [ ] Stop/regenerate controls

### Phase 5: LiveStore Integration (Week 3)

1. **useHubEvents Hook**
   - [ ] Subscribe to /api/events
   - [ ] Commit all event types to LiveStore
   - [ ] Handle reconnection

2. **Data Hooks**
   - [ ] useThreads with filtering
   - [ ] useMessages for thread
   - [ ] useWorkers
   - [ ] useToolProgress

3. **Thread Management**
   - [ ] ThreadList component
   - [ ] New thread creation
   - [ ] Thread title editing

### Phase 6: Workers & Schedules (Week 4)

1. **Worker Dashboard**
   - [ ] WorkerCard component
   - [ ] Real-time status updates
   - [ ] Tool inspection

2. **Schedule Management**
   - [ ] Schedule list
   - [ ] Schedule create/edit forms
   - [ ] Cron expression helper

### Phase 7: Polish (Week 4-5)

1. **UX Improvements**
   - [ ] Dark/light theme
   - [ ] Keyboard navigation
   - [ ] Command palette (Cmd+K)
   - [ ] Toast notifications

2. **Offline Support**
   - [ ] Connection status indicator
   - [ ] Queued message handling
   - [ ] Sync status

3. **Testing & Documentation**
   - [ ] E2E tests for critical flows
   - [ ] Component tests
   - [ ] Usage documentation

---

## Configuration

### Environment Variables

```bash
# packages/web/.env
VITE_HUB_URL=http://localhost:3000
REMY_CLIENT_ID=web-client
REMY_CLIENT_SECRET=your-secret-here
```

### Auth Strategy

**Phase 1: Client Credentials**
```typescript
// Server-side only
export const hubAuth = {
  clientId: process.env.REMY_CLIENT_ID!,
  clientSecret: process.env.REMY_CLIENT_SECRET!,
}
```

**Future: OAuth Support**
```typescript
export interface AuthContext {
  clientId: string
  userId?: string
  getAccessToken: () => Promise<string>
}
```

---

## Open Questions

1. **Real-time Sync Conflict Resolution**: When should we prefer hub data vs local optimistic updates?

2. **Tool Progress UI**: Should progress appear inline with the tool part, or as a separate indicator?

3. **Multi-Tab Support**: How do we handle multiple browser tabs with the same LiveStore?

4. **Attachment Storage**: Where should file attachments be stored? Hub? Separate CDN?

---

## Summary

This design provides a clear path to building a modern web client that:

- Uses AI SDK 6's excellent chat primitives via protocol translation
- Maintains LiveStore as the source of truth for persistent data
- Bridges the hub's approval system with AI SDK's addToolApprovalResponse
- Separates concerns cleanly between streaming chat and persistent state
- Extends the hub protocol to support all AI SDK features
