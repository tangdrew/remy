# Survey: Chat UI + Habit Persistence Integration Points

**Agent:** WildStar  
**Task ID:** remy-qpgahh-mka9g91b7wx  
**Date:** 2026-01-11  

## Executive Summary

This document surveys the existing chat UI framework (AI SDK) and habit tracking persistence layer to identify integration points for building a generative chat UI form with habit persistence.

---

## 1. AI SDK Architecture

### 1.1 Dependencies

**Web Package (`packages/web/package.json`):**
- `@ai-sdk/react`: v3.0.1 - React hooks for AI interactions
- `ai`: v6.0.1 - Core AI SDK library

**Hub Package (`packages/hub/package.json`):**
- `@ai-sdk/anthropic`: v^3.0.0 - Anthropic provider
- `@ai-sdk/mcp`: v^1.0.0 - Model Context Protocol support
- `ai`: v^6.0.0 - Core AI SDK library

### 1.2 Server-Side AI SDK Usage

**Location:** `packages/hub/src/agent/index.ts`

The hub uses **AI SDK 6's `streamText`** API for agent conversations:

```typescript
import { streamText, stepCountIs } from 'ai'

const result = streamText({
  model: agentConfig.model,
  system: agentConfig.systemPrompt,
  messages: modelMessages, // Full conversation history
  tools: workerTools,       // Tool calling support
  stopWhen: stepCountIs(agentConfig.maxSteps),
  onStepFinish: async ({ toolCalls, toolResults }) => {
    // Handle tool execution results
  }
})

// Stream text deltas
for await (const chunk of result.textStream) {
  streamingManager.pushDelta(assistantMessageId, 0, chunk)
}
```

**Key Features:**
- Multi-turn conversation support via `messages` array
- Tool calling with `tools` parameter
- Streaming via `textStream` async iterator
- Step-based execution with `onStepFinish` callback

### 1.3 Client-Side Message Flow

**Location:** `packages/web/src/components/MessageInput.tsx`

Current message sending flow:
1. User types message in contenteditable div
2. Client calls `sendMessage(zero, threadId, content)` → creates user + assistant message stubs via Zero mutations
3. Client calls `triggerRun(threadId, assistantMessageId)` → POST to hub API
4. Hub streams response via SSE (Server-Sent Events)
5. Client uses `useMessageStream(messageId, status)` hook to receive streamed parts

**Location:** `packages/web/src/hooks/useMessageStream.ts`

```typescript
export function useMessageStream(messageId: string | null, messageStatus: string) {
  const [parts, setParts] = useState<Map<number, StreamedPart>>(new Map())
  
  useEffect(() => {
    if (!messageId || messageStatus !== 'streaming') return
    
    const eventSource = new EventSource(getMessageStreamUrl(messageId))
    
    eventSource.addEventListener('part', (e) => { /* Handle new part */ })
    eventSource.addEventListener('delta', (e) => { /* Handle text delta */ })
    eventSource.addEventListener('part_done', (e) => { /* Complete part */ })
    
    return () => eventSource.close()
  }, [messageId, messageStatus])
  
  return { parts, isConnected }
}
```

### 1.4 AI SDK UI Hooks (Available but Not Used)

**Package:** `@ai-sdk/react` v3.0.1

While installed, the project does **NOT currently use** AI SDK UI hooks like:
- `useChat()` - Manages chat state, message history, and streaming
- `useCompletion()` - For single-shot completions
- `useAssistant()` - For OpenAI Assistant API

Instead, the project uses:
- **Zero Sync** for real-time data sync (Rocicorp)
- **Custom SSE streaming** via `useMessageStream`
- **Direct mutations** via `zero.mutate()`

**Recommendation:** For a generative chat UI form, you could either:
1. Continue with custom SSE + Zero (consistent with current architecture)
2. Adopt AI SDK UI hooks for simpler integration (requires architectural shift)

---

## 2. Habit Persistence Layer

### 2.1 Type Definitions

**Location:** `packages/core/src/types/habit.ts`

```typescript
export interface Habit {
  id: string                    // habit_xxxxx (nanoid)
  name: string                  // "Workout", "Meditate"
  description: string | null
  frequency: HabitFrequency     // 'daily' | { type: 'times_per_period', count, period }
  trackingType: HabitTrackingType // 'boolean' | 'numeric'
  targetValue: number | null    // For numeric: goal value
  unit: string | null           // For numeric: "steps", "glasses", "minutes"
  color: string | null
  icon: string | null
  enabled: boolean
  sortOrder: string             // Fractional indexing
  createdAt: Date
  updatedAt: Date
}

export interface HabitEntry {
  id: string                    // entry_xxxxx
  habitId: string               // FK to habit
  date: string                  // "YYYY-MM-DD" - user-selectable for backfill
  completed: boolean            // For boolean habits
  value: number | null          // For numeric habits (float)
  notes: string | null
  createdAt: Date
}
```

### 2.2 Database Queries (Server-Side)

**Location:** `packages/hub/src/db/queries/habits.ts`

Key functions:
- `getEnabledHabits()` - Returns all active habits ordered by sort_order
- `getHabit(id)` - Get single habit by ID
- `getHabitEntry(habitId, date)` - Get entry for specific date
- `createHabitEntry(entry)` - Create new entry
- `updateHabitEntry(id, updates)` - Update existing entry
- `upsertHabitEntry(entry)` - Create or update (uses deterministic IDs)

**Deterministic Entry IDs:**
```typescript
export function generateDeterministicEntryId(habitId: string, date: string): string {
  return `entry_${habitId}_${date}`.replace(/-/g, '')
}
```
This ensures **one entry per habit per date** (prevents duplicates).

### 2.3 Client-Side Mutations (Zero Sync)

**Location:** `packages/web/src/lib/zero-mutations.ts`

```typescript
import { mutators } from '../../../hub/src/db/zero-mutators'

// Create habit
export async function createHabit(zero: ZeroWithMutators, input: {
  name: string
  description?: string
  frequency: HabitFrequency
  trackingType?: 'boolean' | 'numeric'
  targetValue?: number
  unit?: string
  // ...
}): Promise<string> {
  const id = input.id ?? generateId('habit')
  const mutateRequest = mutators.habits.create({ /* ... */ })
  await zero.mutate(mutateRequest)
  return id
}

// Upsert habit entry
export async function upsertHabitEntry(
  zero: ZeroWithMutators,
  habitId: string,
  date: string,
  completed: boolean,
  value?: number,
  notes?: string
): Promise<string> {
  const id = generateHabitEntryId(habitId, date)
  const mutateRequest = mutators.habitEntries.upsert({ /* ... */ })
  await zero.mutate(mutateRequest)
  return id
}
```

**Zero Sync Pattern:**
1. Client calls mutation (e.g., `createHabit(zero, {...})`)
2. Zero applies optimistic update locally (instant UI)
3. Mutation syncs to server via Zero's replication protocol
4. Server writes to Postgres
5. Changes replicate back to all connected clients

### 2.4 Agent Tools (Hub-Native)

**Location:** `packages/hub/src/agent/tools/habit-checkin.ts`

The agent has **direct database access** via Drizzle ORM:

```typescript
export function createHabitCheckinTools(): Record<string, Tool> {
  return {
    habit_status: tool({
      description: 'Get current habit status for today...',
      inputSchema: z.object({
        date: z.string().optional()
      }),
      execute: async (args) => {
        const habitsList = await getEnabledHabits()
        const statuses = await Promise.all(habitsList.map(async (habit) => {
          const entry = await getHabitEntry(habit.id, targetDate)
          return { /* ... */ }
        }))
        return { date, habits: statuses, total, completed, pending }
      }
    }),
    
    habit_checkin: tool({
      description: 'Check in a habit for today or a specific date...',
      inputSchema: z.object({
        habit_id: z.string(),
        date: z.string().optional(),
        completed: z.boolean().optional(),
        value: z.number().optional(),
        notes: z.string().optional()
      }),
      execute: async (args) => {
        const habit = await getHabit(args.habit_id)
        const entry = await upsertHabitEntry({ /* ... */ })
        return { success: true, entry, message }
      }
    })
  }
}
```

**Tool Usage Pattern:**
1. Agent calls tool (e.g., `habit_status()`)
2. Tool queries Drizzle directly (no worker routing needed)
3. Data changes sync via Postgres logical replication (Zero Sync)
4. UI updates automatically via Zero subscriptions

### 2.5 UI Components

**Habit Form (Create/Edit):**  
`packages/web/src/components/habits/HabitForm.tsx`

Form fields:
- Name (required)
- Description (textarea)
- Frequency type (select: 'daily' | 'times_per_period')
- Frequency details (count + period if 'times_per_period')
- Tracking type (select: 'boolean' | 'numeric')
- Target value + unit (if 'numeric')

Submission:
```typescript
interface HabitFormData {
  name: string
  description?: string
  frequency: HabitFrequency
  trackingType: 'boolean' | 'numeric'
  targetValue?: number
  unit?: string
  color?: string
  icon?: string
}

const handleSubmit = async (e: React.FormEvent) => {
  await onSubmit(data) // Caller handles mutation
}
```

**Habit Checkin Display (Tool Result):**  
`packages/web/src/components/habits/HabitCheckinForm.tsx`

Displays habit checkin results from tool calls:
```typescript
interface HabitCheckinResult {
  success: boolean
  entry?: {
    id: string
    habitId: string
    habitName: string
    date: string
    completed: boolean
    value?: number
    notes?: string
  }
  message?: string
  error?: string
}
```

Renders as a styled card showing:
- ✓ Checkmark icon
- Habit name
- Date
- Value (if numeric)
- Notes (if present)

---

## 3. Integration Points for Generative Chat UI Form

### 3.1 Architecture Options

#### Option A: Custom SSE + Zero (Consistent with Current)

**Pros:**
- Consistent with existing architecture
- Leverages Zero's real-time sync
- Works with current hub streaming infrastructure

**Cons:**
- More manual state management
- Need to handle streaming events manually

**Implementation:**
1. Create new chat route (e.g., `/habits/create-with-chat`)
2. Use `MessageInput` component (already handles streaming)
3. Add custom form rendering in `MessageBubble` for habit-specific tool calls
4. Use Zero mutations for persistence (`createHabit`, `upsertHabitEntry`)

#### Option B: AI SDK UI Hooks (Simpler but Architectural Shift)

**Pros:**
- Simpler API (`useChat` hook manages state)
- Built-in streaming support
- Less boilerplate

**Cons:**
- Requires new API endpoint (separate from current hub routes)
- Doesn't leverage Zero Sync (would use AI SDK's state management)
- Inconsistent with rest of app

**Implementation:**
1. Create new API route (`/api/habit-chat`)
2. Use `useChat()` hook in component
3. Handle habit persistence in API route
4. Would need to manually trigger Zero updates for UI sync

**Recommendation:** Use **Option A** (Custom SSE + Zero) for consistency.

### 3.2 Suggested Flow

#### Phase 1: Chat Interface
1. User navigates to `/habits/new-chat` (or similar)
2. Component renders:
   - `MessageInput` (for user input)
   - `MessageList` (for conversation history)
   - Custom message renderer for habit-specific content

#### Phase 2: Agent Interaction
1. User types: "I want to track my morning meditation"
2. Agent calls `habit_status()` to check existing habits
3. Agent asks clarifying questions:
   - "How often do you want to meditate?" → extracts frequency
   - "Is this yes/no or do you track duration?" → extracts trackingType
   - "What's your daily goal?" → extracts targetValue + unit

#### Phase 3: Habit Creation
1. Agent synthesizes responses into `HabitFormData`
2. Agent calls custom tool (needs to be created):
   ```typescript
   habit_create: tool({
     description: 'Create a new habit',
     inputSchema: z.object({
       name: z.string(),
       frequency: z.object({ /* ... */ }),
       trackingType: z.enum(['boolean', 'numeric']),
       // ...
     }),
     execute: async (args) => {
       // Use createHabit mutation from hub
       const id = await createHabitInDb(args)
       return { success: true, habitId: id }
     }
   })
   ```
3. UI shows success message with link to new habit

#### Phase 4: Entry Logging (Optional Follow-up)
1. User types: "I meditated for 15 minutes today"
2. Agent calls `habit_checkin(habitId, { value: 15, completed: true })`
3. UI renders `HabitCheckinForm` component to show confirmation

### 3.3 Required New Components

1. **HabitChatView** (new)
   - Wraps `ChatView` with habit-specific context
   - Adds habit creation success handler
   - Optionally pre-populates thread with system message

2. **HabitCreationTool** (new hub tool)
   - Location: `packages/hub/src/agent/tools/habit-creation.ts`
   - Exports `createHabitCreationTools()`
   - Includes `habit_create` tool that calls Drizzle mutations

3. **HabitFormPreview** (optional, in chat)
   - Shows structured preview of habit before creation
   - Rendered as tool call result in message bubble
   - Similar to `HabitCheckinForm` but for creation

### 3.4 Data Flow Diagram

```
User Input (MessageInput)
  ↓
Zero Mutation (sendMessage)
  ↓
Hub API (POST /threads/:id/run)
  ↓
AI SDK streamText (with habit tools)
  ↓
Tool Call: habit_create({ name, frequency, ... })
  ↓
Drizzle ORM (createHabit query)
  ↓
Postgres Write
  ↓
Zero Sync (logical replication)
  ↓
Client Zero Query (habits.list)
  ↓
UI Update (HabitList, HabitChatView)
```

---

## 4. Code Pointers for Implementation

### 4.1 Files to Reference

**Chat UI Framework:**
- `packages/web/src/components/ChatView.tsx` - Main chat container
- `packages/web/src/components/MessageInput.tsx` - User input handling
- `packages/web/src/components/MessageBubble.tsx` - Message rendering
- `packages/web/src/hooks/useMessageStream.ts` - SSE streaming hook
- `packages/web/src/lib/hub-client.ts` - API client methods

**Habit Persistence:**
- `packages/core/src/types/habit.ts` - TypeScript types
- `packages/hub/src/db/queries/habits.ts` - Database queries
- `packages/web/src/lib/zero-mutations.ts` - Client mutations
- `packages/hub/src/agent/tools/habit-checkin.ts` - Existing agent tools

**AI SDK Server:**
- `packages/hub/src/agent/index.ts` - `streamText` usage, tool calling
- `packages/hub/src/agent/worker-tools.ts` - Tool registration

**Existing Habit UI:**
- `packages/web/src/components/habits/HabitForm.tsx` - Form component
- `packages/web/src/components/habits/HabitCheckinForm.tsx` - Tool result display
- `packages/web/src/routes/habits/new.tsx` - Current creation route

### 4.2 Key Patterns to Follow

**1. Tool Definition Pattern:**
```typescript
import { tool } from 'ai'
import { z } from 'zod'

export function createMyTools(): Record<string, Tool> {
  return {
    my_tool: tool({
      description: 'Clear, concise description for the LLM',
      inputSchema: z.object({
        param: z.string().describe('Parameter description')
      }),
      execute: async (args) => {
        // Direct database access via Drizzle
        const result = await dbQuery(args)
        return { success: true, data: result }
      }
    })
  }
}
```

**2. Zero Mutation Pattern:**
```typescript
import { mutators } from '../../../hub/src/db/zero-mutators'

export async function myMutation(zero: ZeroWithMutators, data: MyData) {
  const id = generateId('prefix')
  const mutateRequest = mutators.table.action({
    id,
    ...data,
    timestamp: Date.now()
  })
  await zero.mutate(mutateRequest)
  return id
}
```

**3. Component + Hook Pattern:**
```typescript
import { useQuery } from '@/store/zero'

export function MyComponent() {
  const [data] = useQuery(queries.myTable.list())
  
  if (!data) return <Skeleton />
  
  return <div>{/* render */}</div>
}
```

### 4.3 Testing Strategy

**Unit Tests:**
- Test tool execution in isolation
- Test Zero mutations
- Test form validation

**Integration Tests:**
- Test agent conversation flow (mock streamText)
- Test habit creation end-to-end
- Test Zero sync (mock server)

**Example Test Location:**
- `packages/hub/src/agent/tools/habit-creation.test.ts`
- `packages/web/src/components/habits/HabitChatView.test.tsx`

---

## 5. Next Steps Recommendations

### Immediate (Before Implementation)
1. ✅ **Survey Complete** (this document)
2. ⏭️ **Create Epic/Tasks** for implementation work
3. ⏭️ **Design Tool Schema** - Define exact parameters for `habit_create` tool
4. ⏭️ **Create Wireframes** - Sketch chat UI flow

### Phase 1: Backend (Hub)
1. Implement `habit_create` tool in `packages/hub/src/agent/tools/habit-creation.ts`
2. Register tool in `packages/hub/src/agent/worker-tools.ts`
3. Write unit tests for tool execution

### Phase 2: Frontend (Web)
1. Create `HabitChatView` component
2. Add route `/habits/new-chat`
3. Add habit-specific message rendering in `MessageBubble`
4. Test streaming + Zero sync integration

### Phase 3: Polish
1. Add loading states
2. Add error handling
3. Add navigation after habit creation
4. Add analytics tracking

---

## Appendix: AI SDK Resources

**Official Docs:**
- AI SDK Core: https://sdk.vercel.ai/docs/ai-sdk-core
- AI SDK UI (React): https://sdk.vercel.ai/docs/ai-sdk-ui/overview
- Tool Calling: https://sdk.vercel.ai/docs/ai-sdk-core/tools-and-tool-calling

**Current Usage in Remy:**
- Server: `streamText()` with full conversation history
- Client: Custom SSE streaming (not using AI SDK UI hooks)
- Tool calling: Hub-native tools with direct DB access

**AI SDK UI Hooks (Available but Unused):**
```typescript
// NOT currently used, but available if needed
import { useChat } from '@ai-sdk/react'

const { messages, input, handleInputChange, handleSubmit } = useChat({
  api: '/api/chat',
  onFinish: (message) => {
    // Handle completion
  }
})
```

---

**End of Survey**
