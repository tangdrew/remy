# Remy v2: Simplified Architecture Design

> A fresh start for Remy - combining web and hub into a Zero-native TanStack Start app with Linear-inspired UX.

**Status:** Design Phase
**Created:** 2026-01-11
**Author:** Generated from codebase analysis

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Current State Analysis](#2-current-state-analysis)
3. [Target Architecture](#3-target-architecture)
4. [Zero-Native Patterns](#4-zero-native-patterns)
5. [Package Structure](#5-package-structure)
6. [Data Model](#6-data-model)
7. [Feature Specifications](#7-feature-specifications)
8. [Linear-Inspired Design System](#8-linear-inspired-design-system)
9. [Worker Integration](#9-worker-integration)
10. [Implementation Phases](#10-implementation-phases)
11. [Key Decisions](#11-key-decisions)
12. [Appendix: Code Examples](#appendix-code-examples)

---

## 1. Executive Summary

### The Problem

Remy has evolved through multiple architectural iterations:
- SQLite → Postgres migration
- Durable Streams → Zero sync migration  
- Separate `hub` (Hono server) and `web` (TanStack Start) packages
- Complex integration patterns between packages

This creates:
- **Unnecessary complexity** - Two separate apps that could be one
- **Integration overhead** - Protocol translation between hub and web
- **Deployment friction** - Multiple services to manage
- **Cognitive load** - Understanding requires traversing multiple packages

### The Solution

**Combine everything into a single Zero-native TanStack Start app:**

```
Current:  packages/hub + packages/web + coordination overhead
Target:   packages/server (single TanStack Start app with Zero)
```

### Key Principles

1. **Zero-Native First** - All data flows through Zero mutations/queries
2. **Single App Deployment** - One TanStack Start app serves everything
3. **Workers Stay Remote** - Keep distributed tool execution, simplify the hub
4. **Linear-Inspired UX** - Command palette, keyboard-first, fluid animations
5. **Fresh Start** - No migration baggage, clean patterns from day one

### Benefits

| Aspect | Current | v2 |
|--------|---------|-----|
| **Packages to maintain** | 7 | 5 (server, core, worker, tools, cli) |
| **Deployment** | Hub + Web + Zero-cache + Local Postgres | TanStack Start + Zero-cache + Local Postgres |
| **Data layer** | Drizzle + Zero + HTTP APIs | Zero mutations/queries primarily |
| **Type safety** | Requires manual coordination | Single source via Drizzle → drizzle-zero |
| **Database** | Existing Postgres | Same DB, schema evolution via migrations |

---

## 2. Current State Analysis

### What Works Well (Keep)

1. **Zero Sync** - Real-time reactive queries are excellent
2. **Task Model** - GTD-style inbox/today/anytime works well
3. **Thread/Chat UX** - AI conversation model is solid
4. **Worker Architecture** - Distributed tool execution is valuable
5. **Habit Tracking** - Simple but effective habit system
6. **Scheduler** - Cron-based automation works

### What's Problematic (Change)

1. **Dual App Complexity** - Hub and Web are tightly coupled anyway
2. **Protocol Translation** - Hub SSE → AI SDK stream conversion is brittle
3. **Auth Fragmentation** - Different auth patterns in different places
4. **HTTP API Overhead** - Many endpoints that could be Zero mutations
5. **State Duplication** - Some state in Postgres, some in Zero, some in memory

### Lessons Learned

From reviewing the codebase evolution:

1. **Zero queries should be the primary data access pattern** - Not HTTP APIs
2. **Server functions are sufficient for non-synced operations**
3. **Streaming responses need special handling** - Keep SSE for LLM streaming
4. **Workers benefit from simple HTTP polling** - SSE was overengineered

---

## 3. Target Architecture

### System Overview

```
                                 Local Postgres (localhost:5432/remy)
                                   ┌─────────────────┐
                                   │  Source of Truth │
                                   │  - threads       │
                                   │  - messages      │
                                   │  - tasks         │
                                   │  - habits        │
                                   │  - workers       │
                                   │  - schedules     │
                                   └────────┬────────┘
                                            │ Logical Replication
                                            ▼
                                   ┌─────────────────┐
                                   │   zero-cache    │
                                   │  (SQLite replica)│
                                   │   Port 4848     │
                                   └────────┬────────┘
                                            │
                 ┌──────────────────────────┼──────────────────────────┐
                 │                          │                          │
                 ▼                          ▼                          ▼
        ┌────────────────┐        ┌────────────────┐          ┌────────────────┐
        │  TanStack Start │        │   Browser      │          │   Workers      │
        │  Server         │        │   (Zero React) │          │  (HTTP Poll)   │
        │  - SSE streams  │◄──────►│   - useQuery   │          │  - Tool exec   │
        │  - Worker API   │        │   - mutations  │          │  - Heartbeat   │
        │  - Scheduler    │        │   - Optimistic │          │  - Results     │
        └────────────────┘        └────────────────┘          └────────────────┘
```

### Data Flow Patterns

**Pattern 1: Read Data (Most Common)**
```
Browser → Zero useQuery → zero-cache → (auto-synced from Postgres)
```

**Pattern 2: Write Data (Most Common)**
```
Browser → Zero mutation → zero-cache → Postgres → (auto-synced to all clients)
```

**Pattern 3: LLM Streaming**
```
Browser → Server Function → AI SDK → SSE → Browser (not via Zero)
```

**Pattern 4: Worker Communication**
```
Worker → HTTP Poll → Server → Postgres (via Drizzle, not Zero)
```

**Pattern 5: Scheduled Tasks**
```
Scheduler (in-process) → Zero mutation → Postgres → zero-cache → Clients
```

---

## 4. Zero-Native Patterns

### Schema Strategy: Drizzle as Single Source of Truth

We use **drizzle-zero** to generate Zero client schemas from Drizzle schemas. This ensures:
- Single source of truth for all types
- Schema changes propagate automatically
- No manual sync between Drizzle and Zero

```
Drizzle Schema (drizzle-schema.ts)
        │
        ▼ drizzle-zero generate
        │
Zero Schema (zero-schema.generated.ts)
        │
        ▼ imported by
        │
Client + Server
```

**Workflow:**
```bash
# After modifying drizzle-schema.ts:
bun run db:generate        # Generate Drizzle migrations
bun run db:push            # Apply to Postgres
bunx drizzle-zero ...      # Regenerate Zero schema
```

### Drizzle Schema (Source of Truth)

The existing `packages/hub/src/db/drizzle-schema.ts` is already comprehensive. For v2, we'll:
1. Keep it as-is (it's the source of truth)
2. Move it to `packages/server/src/db/drizzle-schema.ts`
3. Continue using drizzle-zero for Zero schema generation

Key tables already defined:
- `threads` - Conversations
- `messages` - Chat messages
- `messageParts` - Streaming message parts
- `tasks` - GTD task management
- `habits` / `habitEntries` - Habit tracking
- `workers` - Distributed tool executors
- `toolCalls` - Tool execution records
- `approvals` - Human-in-the-loop approvals
- `schedules` / `scheduleRuns` - Cron automation

### Generated Zero Schema

The Zero schema is auto-generated via drizzle-zero (already set up):

```typescript
// packages/server/src/db/zero-schema.generated.ts
// This file was automatically generated by drizzle-zero.
// You should NOT make any changes in this file as it will be overwritten.

import type { ReadonlyJSONValue, Row } from "@rocicorp/zero";
import { createBuilder } from "@rocicorp/zero";

// ... auto-generated tables and relationships
```

### drizzle-zero Configuration

```typescript
// drizzle-zero.config.ts (already exists in hub)
export default {
  input: './src/db/drizzle-schema.ts',
  output: './src/db/zero-schema.generated.ts',
  // Timestamps converted to numbers for Zero
  // JSON columns preserved
  // Relationships inferred from foreign keys
}
```

### Mutators (Following zbugs)

```typescript
// packages/server/src/shared/mutators.ts
import { defineMutator, defineMutators } from '@rocicorp/zero';
import { z } from 'zod/mini';
import { builder } from './schema';

export const mutators = defineMutators({
  thread: {
    create: defineMutator(
      z.object({
        id: z.string(),
        title: z.optional(z.string()),
        sourceType: z.enum(['user', 'schedule']),
        sourceId: z.optional(z.string()),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.thread.insert({
          ...args,
          status: 'active',
        });
      }
    ),

    updateTitle: defineMutator(
      z.object({
        id: z.string(),
        title: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.thread.update(args);
      }
    ),

    complete: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.thread.update({
          id: args.id,
          status: 'completed',
          updatedAt: args.updatedAt,
        });
      }
    ),

    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.thread.delete({ id });
    }),
  },

  message: {
    create: defineMutator(
      z.object({
        id: z.string(),
        threadId: z.string(),
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
        createdAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.message.insert(args);
        // Update thread's updatedAt
        await tx.mutate.thread.update({
          id: args.threadId,
          updatedAt: args.createdAt,
        });
      }
    ),
  },

  task: {
    create: defineMutator(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.optional(z.string()),
        status: z.enum(['inbox', 'today', 'anytime', 'someday', 'logbook']),
        priority: z.number(),
        sortOrder: z.string(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.task.insert(args);
      }
    ),

    update: defineMutator(
      z.object({
        id: z.string(),
        title: z.optional(z.string()),
        description: z.optional(z.string()),
        status: z.optional(z.enum(['inbox', 'today', 'anytime', 'someday', 'logbook'])),
        priority: z.optional(z.number()),
        sortOrder: z.optional(z.string()),
        dueAt: z.optional(z.nullable(z.number())),
        scheduledAt: z.optional(z.nullable(z.number())),
        project: z.optional(z.nullable(z.string())),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.task.update(args);
      }
    ),

    complete: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.task.update({
          id: args.id,
          status: 'logbook',
          updatedAt: args.updatedAt,
        });
      }
    ),

    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.task.delete({ id });
    }),
  },

  habit: {
    create: defineMutator(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.optional(z.string()),
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        targetCount: z.number(),
        color: z.optional(z.string()),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habit.insert({
          ...args,
          archived: false,
        });
      }
    ),

    checkin: defineMutator(
      z.object({
        id: z.string(),
        habitId: z.string(),
        date: z.string(),
        count: z.number(),
        note: z.optional(z.string()),
        createdAt: z.number(),
      }),
      async ({ tx, args }) => {
        // Upsert for the same habit+date
        await tx.mutate.habitEntry.upsert(args);
      }
    ),

    archive: defineMutator(
      z.object({
        id: z.string(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.habit.update({
          id: args.id,
          archived: true,
          updatedAt: args.updatedAt,
        });
      }
    ),
  },

  approval: {
    resolve: defineMutator(
      z.object({
        id: z.string(),
        decision: z.enum(['approved', 'denied']),
        decidedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.approval.update({
          id: args.id,
          status: args.decision,
          decidedAt: args.decidedAt,
        });
      }
    ),
  },

  schedule: {
    create: defineMutator(
      z.object({
        id: z.string(),
        name: z.string(),
        cron: z.string(),
        prompt: z.string(),
        titleTemplate: z.optional(z.string()),
        timezone: z.string(),
        createdAt: z.number(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.schedule.insert({
          ...args,
          enabled: true,
        });
      }
    ),

    toggle: defineMutator(
      z.object({
        id: z.string(),
        enabled: z.boolean(),
        updatedAt: z.number(),
      }),
      async ({ tx, args }) => {
        await tx.mutate.schedule.update(args);
      }
    ),

    delete: defineMutator(z.string(), async ({ tx, args: id }) => {
      await tx.mutate.schedule.delete({ id });
    }),
  },
});
```

### React Integration

```typescript
// packages/server/src/components/providers/zero-provider.tsx
import { ZeroProvider } from '@rocicorp/zero/react';
import { ReactNode } from 'react';
import { mutators } from '../../shared/mutators';
import { schema } from '../../shared/schema';

export function RemyZeroProvider({ children }: { children: ReactNode }) {
  return (
    <ZeroProvider
      schema={schema}
      cacheURL={import.meta.env.VITE_ZERO_CACHE_URL}
      userID="default-user" // Single-user app
      mutators={mutators}
      logLevel="info"
      mutateURL="/api/mutate"
      queryURL="/api/query"
    >
      {children}
    </ZeroProvider>
  );
}
```

---

## 5. Package Structure

### New Structure

```
remy/
├── packages/
│   ├── server/                    # NEW: Combined TanStack Start app
│   │   ├── src/
│   │   │   ├── routes/            # TanStack Router file-based routes
│   │   │   │   ├── __root.tsx     # Root layout
│   │   │   │   ├── index.tsx      # Dashboard
│   │   │   │   ├── threads/
│   │   │   │   │   ├── index.tsx
│   │   │   │   │   └── $id.tsx
│   │   │   │   ├── tasks/
│   │   │   │   │   ├── index.tsx  # Inbox (default)
│   │   │   │   │   ├── today.tsx
│   │   │   │   │   ├── anytime.tsx
│   │   │   │   │   └── someday.tsx
│   │   │   │   ├── habits/
│   │   │   │   │   ├── index.tsx
│   │   │   │   │   └── $id.tsx
│   │   │   │   ├── schedules/
│   │   │   │   │   └── index.tsx
│   │   │   │   ├── workers/
│   │   │   │   │   └── index.tsx
│   │   │   │   └── api/           # API routes (TanStack Start)
│   │   │   │       ├── query.ts   # Zero query handler
│   │   │   │       ├── mutate.ts  # Zero mutate handler
│   │   │   │       ├── chat.ts    # SSE streaming for LLM
│   │   │   │       └── workers/   # Worker HTTP endpoints
│   │   │   │           ├── register.ts
│   │   │   │           ├── heartbeat.ts
│   │   │   │           ├── poll.ts
│   │   │   │           └── result.ts
│   │   │   │
│   │   │   ├── db/                # Database layer
│   │   │   │   ├── drizzle-schema.ts      # SOURCE OF TRUTH
│   │   │   │   ├── zero-schema.generated.ts  # Auto-generated by drizzle-zero
│   │   │   │   ├── drizzle-client.ts      # Postgres connection
│   │   │   │   ├── mutators.ts            # Zero custom mutators
│   │   │   │   └── migrations/            # Drizzle migrations
│   │   │   │
│   │   │   ├── components/
│   │   │   │   ├── providers/     # Context providers
│   │   │   │   ├── layout/        # App shell, sidebar, header
│   │   │   │   ├── chat/          # Thread/chat components
│   │   │   │   ├── tasks/         # Task management
│   │   │   │   ├── habits/        # Habit tracking
│   │   │   │   ├── schedules/     # Schedule management
│   │   │   │   ├── workers/       # Worker status
│   │   │   │   ├── command/       # Command palette
│   │   │   │   └── ui/            # Base shadcn components
│   │   │   │
│   │   │   ├── lib/
│   │   │   │   ├── agent/         # AI agent logic
│   │   │   │   ├── scheduler/     # Cron scheduler
│   │   │   │   ├── streaming/     # SSE stream helpers
│   │   │   │   └── utils.ts
│   │   │   │
│   │   │   ├── hooks/
│   │   │   │   ├── use-threads.ts
│   │   │   │   ├── use-tasks.ts
│   │   │   │   ├── use-habits.ts
│   │   │   │   ├── use-command.ts
│   │   │   │   └── use-keyboard.ts
│   │   │   │
│   │   │   ├── router.tsx
│   │   │   └── main.tsx
│   │   │
│   │   ├── drizzle.config.ts      # Drizzle Kit config
│   │   ├── drizzle-zero.config.ts # drizzle-zero config
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   └── tailwind.config.ts
│   │
│   ├── cli/                       # KEEP: Dev/prod coordination
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── commands/
│   │   │   │   ├── dev.ts         # Start dev environment
│   │   │   │   ├── prod.ts        # Start production
│   │   │   │   └── worker.ts      # Worker management
│   │   │   └── utils/
│   │   └── package.json
│   │
│   ├── core/                      # KEEP: Shared types and utilities
│   │   ├── src/
│   │   │   ├── types/
│   │   │   ├── protocol/          # Worker protocol types
│   │   │   └── utils/
│   │   └── package.json
│   │
│   ├── worker/                    # KEEP: Worker runtime
│   │   ├── src/
│   │   │   ├── runtime.ts
│   │   │   ├── plugins/
│   │   │   └── connection.ts      # HTTP polling to server
│   │   └── package.json
│   │
│   └── tools/                     # KEEP: Tool implementations
│       ├── src/
│       │   ├── fs/
│       │   ├── shell/
│       │   └── obsidian/
│       └── package.json
│
├── docker-compose.yml             # zero-cache only (connects to local Postgres via host.docker.internal)
├── .env                           # DATABASE_URL, ZERO_PORT, etc.
├── package.json
└── README.md
```

### Infrastructure

**Local Postgres** (not Docker):
- URL: `postgresql://postgres:password@localhost:5432/remy`
- Requirement: `wal_level=logical` for Zero replication

**zero-cache** (Docker):
- Runs via `docker-compose up zero-cache`
- Connects to local Postgres via `host.docker.internal:5432`
- Exposes port 4848 for client connections

**Development Flow:**
```bash
# 1. Ensure local Postgres is running with wal_level=logical
# 2. Start zero-cache
docker-compose up -d zero-cache

# 3. Start the server (TanStack Start)
cd packages/server && bun run dev
```

### Packages to Remove

After v2 is stable:
- `packages/hub` - Absorbed into `packages/server`
- `packages/web` - Absorbed into `packages/server`
- `packages/client` - TUI client (defer for later if needed)

### Packages to Keep

- `packages/cli` - Keep separate for coordinating dev/prod environments, worker management
- `packages/core` - Shared types and utilities
- `packages/worker` - Worker runtime
- `packages/tools` - Tool implementations

---

## 6. Data Model

### Entity Relationships

```
┌────────────────────────────────────────────────────────────────────────────┐
│                            Core Entities                                    │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌──────────┐      ┌──────────┐      ┌──────────┐      ┌──────────┐       │
│  │ Schedule │─────>│  Thread  │<─────│  Task    │      │  Habit   │       │
│  │          │      │          │      │          │      │          │       │
│  │ cron     │      │ title    │      │ title    │      │ name     │       │
│  │ prompt   │      │ status   │      │ status   │      │ frequency│       │
│  │ enabled  │      │          │      │ priority │      │ target   │       │
│  └──────────┘      └────┬─────┘      └──────────┘      └────┬─────┘       │
│                         │                                    │             │
│              ┌──────────┼──────────┐                         │             │
│              │          │          │                         │             │
│              ▼          ▼          ▼                         ▼             │
│        ┌──────────┐ ┌──────────┐ ┌──────────┐         ┌──────────┐        │
│        │ Message  │ │ ToolCall │ │ Approval │         │HabitEntry│        │
│        │          │ │          │ │          │         │          │        │
│        │ role     │ │ tool     │ │ status   │         │ date     │        │
│        │ content  │ │ status   │ │ decision │         │ count    │        │
│        │          │ │ result   │ │          │         │          │        │
│        └──────────┘ └────┬─────┘ └──────────┘         └──────────┘        │
│                          │                                                 │
│                          ▼                                                 │
│                    ┌──────────┐                                            │
│                    │  Worker  │                                            │
│                    │          │                                            │
│                    │ status   │                                            │
│                    │ tools    │                                            │
│                    │ caps     │                                            │
│                    └──────────┘                                            │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### Status Enums

**Thread Status:**
- `active` - Conversation in progress
- `completed` - Agent finished
- `cancelled` - User cancelled

**Task Status (GTD Model):**
- `inbox` - New, needs processing
- `today` - Planned for today
- `anytime` - Ready when there's time
- `someday` - Maybe later
- `logbook` - Completed

**ToolCall Status:**
- `pending` - Waiting for worker
- `running` - Worker executing
- `completed` - Success
- `failed` - Error
- `cancelled` - Aborted

**Approval Status:**
- `pending` - Waiting for user
- `approved` - User approved
- `denied` - User denied
- `expired` - Timed out

---

## 7. Feature Specifications

### 7.1 Threads & Chat

**Core Functionality:**
- Create threads via user message or schedule
- Stream AI responses via SSE
- Tool calling with approval flow
- Message history with optimistic updates

**Zero Queries:**
```typescript
// Active threads sorted by update
const activeThreads = builder.thread
  .where('status', 'active')
  .orderBy('updatedAt', 'desc')
  .limit(50);

// Thread with messages
const threadWithMessages = (id: string) =>
  builder.thread
    .where('id', id)
    .related('messages', (q) => q.orderBy('createdAt', 'asc'));
```

**SSE Streaming (Server-side):**
```typescript
// routes/api/chat.ts
export const POST = createAPIFileRoute('/api/chat')({
  handler: async ({ request }) => {
    const { threadId, message } = await request.json();
    
    // Create user message via Zero mutation
    await serverMutate('message.create', {
      id: nanoid(),
      threadId,
      role: 'user',
      content: message,
      createdAt: Date.now(),
    });
    
    // Stream AI response via SSE
    const stream = new ReadableStream({
      async start(controller) {
        const result = await agent.run(threadId, message);
        
        for await (const chunk of result.textStream) {
          controller.enqueue(`data: ${JSON.stringify({ type: 'delta', text: chunk })}\n\n`);
        }
        
        // Save complete message
        await serverMutate('message.create', {
          id: nanoid(),
          threadId,
          role: 'assistant',
          content: result.fullText,
          createdAt: Date.now(),
        });
        
        controller.enqueue('data: [DONE]\n\n');
        controller.close();
      },
    });
    
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  },
});
```

### 7.2 Task Management

**Core Functionality:**
- Inbox capture (quick add)
- GTD workflow (inbox → today/anytime/someday)
- Drag-and-drop reordering
- Priority levels
- Due dates and scheduling
- Link tasks to threads

**Key Interactions:**
- `Cmd+N` - Quick capture
- `Cmd+T` - Jump to today
- `Cmd+I` - Jump to inbox
- Drag between lists
- Click to expand details

**Zero Queries:**
```typescript
const inboxTasks = builder.task
  .where('status', 'inbox')
  .orderBy('sortOrder', 'asc');

const todayTasks = builder.task
  .where('status', 'today')
  .orderBy('priority', 'desc')
  .orderBy('sortOrder', 'asc');

const tasksWithThread = (id: string) =>
  builder.task
    .where('id', id)
    .related('thread', (q) => q.related('messages'));
```

### 7.3 Habit Tracking

**Core Functionality:**
- Define habits with frequency (daily/weekly/monthly)
- Target count per period
- Check-in with optional notes
- Streak tracking
- Calendar/heatmap visualization

**Zero Queries:**
```typescript
const activeHabits = builder.habit
  .where('archived', false)
  .orderBy('createdAt', 'asc');

const habitWithEntries = (id: string, startDate: string, endDate: string) =>
  builder.habit
    .where('id', id)
    .related('entries', (q) =>
      q.where('date', '>=', startDate).where('date', '<=', endDate)
    );
```

### 7.4 Schedules

**Core Functionality:**
- Cron-based scheduling
- Template variables in prompts
- Enable/disable schedules
- Execution history via threads

**Server-Side Scheduler:**
```typescript
// lib/scheduler/index.ts
export function startScheduler() {
  const interval = setInterval(async () => {
    const now = Date.now();
    const dueSchedules = await db.select()
      .from(schedules)
      .where(and(
        eq(schedules.enabled, true),
        lte(schedules.nextRunAt, now)
      ));
    
    for (const schedule of dueSchedules) {
      const threadId = nanoid();
      
      // Create thread via Zero mutation
      await serverMutate('thread.create', {
        id: threadId,
        title: expandTemplate(schedule.titleTemplate, now),
        sourceType: 'schedule',
        sourceId: schedule.id,
        createdAt: now,
        updatedAt: now,
      });
      
      // Run agent (will create messages via mutations)
      await agent.run(threadId, expandTemplate(schedule.prompt, now));
      
      // Update next run time
      const next = getNextRun(schedule.cron, schedule.timezone);
      await db.update(schedules)
        .set({ nextRunAt: next, lastRunAt: now })
        .where(eq(schedules.id, schedule.id));
    }
  }, 60_000); // Check every minute
  
  return () => clearInterval(interval);
}
```

### 7.5 Workers

**Core Functionality:**
- HTTP-based registration and heartbeat
- Poll-based task assignment
- Result submission
- Online/offline status

**Worker API Routes:**
```typescript
// routes/api/workers/poll.ts
export const GET = createAPIFileRoute('/api/workers/poll')({
  handler: async ({ request }) => {
    const workerId = request.headers.get('X-Worker-ID');
    const timeout = 30_000; // 30s long-poll
    const start = Date.now();
    
    while (Date.now() - start < timeout) {
      const pending = await db.select()
        .from(toolCalls)
        .where(and(
          eq(toolCalls.workerId, workerId),
          eq(toolCalls.status, 'pending')
        ))
        .limit(5);
      
      if (pending.length > 0) {
        // Mark as running
        await db.update(toolCalls)
          .set({ status: 'running', startedAt: Date.now() })
          .where(inArray(toolCalls.id, pending.map(p => p.id)));
        
        return Response.json({ tasks: pending });
      }
      
      await sleep(1000);
    }
    
    return Response.json({ tasks: [] });
  },
});
```

---

## 8. Linear-Inspired Design System

### Core Principles

1. **Keyboard-First** - Every action has a shortcut
2. **Dense Information** - Efficient use of space
3. **Fluid Animations** - 60fps transitions
4. **Command Palette** - `Cmd+K` for everything
5. **Minimal Chrome** - Content takes center stage

### Command Palette

```typescript
// components/command/CommandPalette.tsx
const commands: Command[] = [
  // Navigation
  { id: 'nav-threads', label: 'Go to Threads', shortcut: 'G T', action: () => navigate('/threads') },
  { id: 'nav-inbox', label: 'Go to Inbox', shortcut: 'G I', action: () => navigate('/tasks/inbox') },
  { id: 'nav-today', label: 'Go to Today', shortcut: 'G D', action: () => navigate('/tasks/today') },
  { id: 'nav-habits', label: 'Go to Habits', shortcut: 'G H', action: () => navigate('/habits') },
  
  // Actions
  { id: 'new-thread', label: 'New Thread', shortcut: 'C', action: createThread },
  { id: 'new-task', label: 'New Task', shortcut: 'N', action: openQuickCapture },
  { id: 'search', label: 'Search...', shortcut: '/', action: openSearch },
  
  // Thread actions (contextual)
  { id: 'thread-delete', label: 'Delete Thread', shortcut: 'D', context: 'thread', action: deleteThread },
  { id: 'thread-rename', label: 'Rename Thread', shortcut: 'R', context: 'thread', action: renameThread },
  
  // Task actions (contextual)
  { id: 'task-complete', label: 'Complete Task', shortcut: 'E', context: 'task', action: completeTask },
  { id: 'task-today', label: 'Move to Today', shortcut: 'T', context: 'task', action: moveToToday },
];
```

### Global Keyboard Shortcuts

```typescript
// hooks/use-keyboard.ts
const globalShortcuts: Shortcut[] = [
  { keys: ['Meta', 'k'], action: () => openCommandPalette() },
  { keys: ['Escape'], action: () => closeModals() },
  { keys: ['g', 't'], action: () => navigate('/threads'), sequential: true },
  { keys: ['g', 'i'], action: () => navigate('/tasks/inbox'), sequential: true },
  { keys: ['g', 'd'], action: () => navigate('/tasks/today'), sequential: true },
  { keys: ['c'], action: () => createNewThread() },
  { keys: ['n'], action: () => openQuickCapture() },
  { keys: ['/'], action: () => focusSearch() },
];
```

### Animation Patterns

```typescript
// lib/animations.ts
export const transitions = {
  // List item enter/exit
  listItem: {
    initial: { opacity: 0, x: -8 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: 8 },
    transition: { duration: 0.15, ease: [0.25, 0.1, 0.25, 1] },
  },
  
  // Sidebar collapse
  sidebar: {
    expanded: { width: 240 },
    collapsed: { width: 64 },
    transition: { duration: 0.2, ease: [0.25, 0.1, 0.25, 1] },
  },
  
  // Modal/dialog
  modal: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.96 },
    transition: { duration: 0.15 },
  },
  
  // Command palette
  command: {
    initial: { opacity: 0, y: -8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -8 },
    transition: { duration: 0.1 },
  },
};
```

### Component Density

```typescript
// Compact list items (Linear-style)
<div className="flex items-center gap-2 px-2 py-1.5 text-sm">
  <StatusIcon status={thread.status} className="h-3 w-3 flex-shrink-0" />
  <span className="truncate flex-1">{thread.title || 'New Thread'}</span>
  <span className="text-xs text-muted-foreground flex-shrink-0">
    {formatRelative(thread.updatedAt)}
  </span>
</div>

// Dense keyboard hint
<kbd className="px-1 py-0.5 text-[10px] bg-muted rounded">
  ⌘K
</kbd>
```

### Color System

Following the dark-mode aesthetic from the concept image:

```css
/* Dark theme (primary) */
:root {
  --background: 0 0% 7%;        /* Near black */
  --foreground: 0 0% 95%;       /* Off-white */
  --muted: 0 0% 15%;            /* Dark gray */
  --muted-foreground: 0 0% 60%; /* Medium gray */
  --accent: 142 76% 36%;        /* Green accent */
  --accent-foreground: 0 0% 98%;
  --destructive: 0 84% 60%;     /* Red */
  --border: 0 0% 15%;
  --ring: 142 76% 36%;
}

/* Status colors */
--status-active: 142 76% 36%;   /* Green */
--status-pending: 45 93% 47%;   /* Amber */
--status-completed: 217 91% 60%; /* Blue */
--status-failed: 0 84% 60%;     /* Red */
```

---

## 9. Worker Integration

### Architecture

Workers connect via HTTP polling (no SSE complexity):

```
Worker                           Server
  │                                │
  │── POST /api/workers/register ─>│  Register tools
  │<─────────────────── 200 OK ────│
  │                                │
  ├── GET /api/workers/poll ──────>│  Long-poll for tasks
  │   (30s timeout)                │  (blocks until task or timeout)
  │<─────────── { tasks: [...] } ──│
  │                                │
  │── POST /api/workers/result ───>│  Submit result
  │<─────────────────── 200 OK ────│
  │                                │
  │── POST /api/workers/heartbeat─>│  Every 30s
  │<─────────────────── 200 OK ────│
  │                                │
```

### Tool Routing

When the agent calls a tool:

1. Agent emits `tool.calling` event
2. Server finds online worker with matching capability
3. Server inserts `toolCall` row with `status: 'pending'`, `workerId: <worker>`
4. Worker polls, receives task, marks `running`
5. Worker executes, submits result
6. Server updates `toolCall` with result, marks `completed`
7. Zero syncs result to client
8. Agent resumes with tool result

### Worker Package (Simplified)

```typescript
// packages/worker/src/runtime.ts
export class WorkerRuntime {
  private workerId: string;
  private serverUrl: string;
  private plugins: ToolPlugin[];
  private running = false;

  async start() {
    await this.register();
    this.running = true;
    this.pollLoop();
    this.heartbeatLoop();
  }

  private async register() {
    const tools = this.plugins.flatMap(p => p.tools);
    const capabilities = this.plugins.flatMap(p => p.capabilities || []);
    
    await fetch(`${this.serverUrl}/api/workers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workerId: this.workerId,
        tools,
        capabilities,
        platform: { os: process.platform, arch: process.arch },
      }),
    });
  }

  private async pollLoop() {
    while (this.running) {
      try {
        const response = await fetch(
          `${this.serverUrl}/api/workers/poll`,
          { headers: { 'X-Worker-ID': this.workerId } }
        );
        
        const { tasks } = await response.json();
        
        for (const task of tasks) {
          const result = await this.executeTask(task);
          await this.submitResult(task.id, result);
        }
      } catch (error) {
        console.error('Poll error:', error);
        await sleep(5000); // Back off on error
      }
    }
  }

  private async executeTask(task: ToolCallTask) {
    const plugin = this.findPlugin(task.tool);
    if (!plugin) {
      return { error: { code: 'unknown_tool', message: `Unknown tool: ${task.tool}` } };
    }
    
    try {
      const result = await plugin.execute(task.tool, task.arguments);
      return { result };
    } catch (error) {
      return { error: { code: 'execution_error', message: String(error) } };
    }
  }
}
```

---

## 10. Implementation Phases

### Phase 1: Foundation (Week 1-2)

**Goal:** Minimal TanStack Start app with Zero integration

- [ ] Initialize `packages/server` with TanStack Start template
- [ ] Copy Drizzle schema from hub (single source of truth)
- [ ] Copy drizzle-zero config, regenerate Zero schema
- [ ] Configure Drizzle client to connect to existing Postgres
- [ ] Create Zero API routes (query, mutate) - port from hub
- [ ] Set up Tailwind + shadcn/ui base components
- [ ] Basic layout (sidebar, header)
- [ ] Verify connection to local Postgres (`postgresql://postgres:password@localhost:5432/remy`)
- [ ] Verify zero-cache replicating from local Postgres

**Deliverable:** App shell that syncs with Zero (existing data visible)

### Phase 2: Thread & Chat (Week 2-3)

**Goal:** Working AI chat with streaming

- [ ] Thread list with Zero queries
- [ ] Chat view with message history
- [ ] SSE streaming endpoint for AI responses
- [ ] AI SDK integration for Claude
- [ ] Message input with optimistic updates
- [ ] Tool calling display (without execution)

**Deliverable:** Can have AI conversations

### Phase 3: Task Management (Week 3-4)

**Goal:** Full GTD workflow

- [ ] Task list views (inbox, today, anytime, someday, logbook)
- [ ] Quick capture modal
- [ ] Drag-and-drop reordering
- [ ] Task detail panel
- [ ] Link tasks to threads
- [ ] Due dates and scheduling

**Deliverable:** Full task management system

### Phase 4: Workers & Tools (Week 4-5)

**Goal:** Distributed tool execution

- [ ] Worker HTTP API (register, poll, result, heartbeat)
- [ ] Worker status display
- [ ] Tool routing logic
- [ ] Approval flow (pending, approve, deny)
- [ ] Port existing tools from packages/tools

**Deliverable:** Tools execute on workers

### Phase 5: Habits & Schedules (Week 5-6)

**Goal:** Complete feature parity

- [ ] Habit CRUD
- [ ] Habit check-in
- [ ] Calendar/heatmap visualization
- [ ] Schedule CRUD
- [ ] Scheduler service
- [ ] Schedule execution (creates threads)

**Deliverable:** All features working

### Phase 6: Polish (Week 6-7)

**Goal:** Linear-quality UX

- [ ] Command palette (Cmd+K)
- [ ] Global keyboard shortcuts
- [ ] Animations (list items, modals, transitions)
- [ ] Loading states and skeletons
- [ ] Error handling and toasts
- [ ] Dark theme refinement
- [ ] Mobile responsiveness

**Deliverable:** Production-ready app

### Phase 7: Cleanup & Transition (Week 7-8)

**Goal:** Transition complete

- [ ] Verify all features working with existing database
- [ ] Update CLI to start new server package instead of hub+web
- [ ] Remove old packages (hub, web, client)
- [ ] Update documentation
- [ ] Update Makefile
- [ ] End-to-end testing

**Deliverable:** Single server package deployment, existing data preserved

---

## 11. Key Decisions

### Decision 1: Zero as Primary Data Layer

**Choice:** Use Zero mutations/queries for all client-server data, Drizzle only for server-side operations (scheduler, worker DB updates)

**Rationale:**
- Simpler mental model
- Optimistic updates everywhere
- No API contract maintenance
- Type safety from schema

**Tradeoff:** Server-side code needs two patterns (Zero for client-synced, Drizzle for internal)

### Decision 2: SSE for LLM Streaming

**Choice:** Keep SSE endpoint for AI responses, not Zero

**Rationale:**
- Zero is for state sync, not streaming
- SSE is the right tool for LLM token streaming
- Matches AI SDK expectations

**Tradeoff:** Hybrid approach (Zero + SSE)

### Decision 3: HTTP Polling for Workers

**Choice:** Workers poll for tasks instead of SSE push

**Rationale:**
- Simpler connection management
- No reconnection complexity
- Works across firewalls
- ~500ms latency acceptable for background tasks

**Tradeoff:** Slightly higher latency than push

### Decision 4: Single TanStack Start App

**Choice:** Combine hub and web into single app

**Rationale:**
- Simpler deployment (one process)
- No protocol translation needed
- Shared code just works
- Better DX

**Tradeoff:** Can't scale API and UI independently (unlikely to matter for personal use)

### Decision 5: Use Existing Database

**Choice:** Use the existing Remy Postgres database, evolve schema via migrations

**Rationale:**
- Preserve all existing threads, tasks, habits data
- Schema is already well-designed
- Drizzle migrations handle schema evolution
- Zero already configured for this DB

**Approach:**
- Use existing local Postgres at `postgresql://postgres:password@localhost:5432/remy`
- zero-cache connects to local Postgres (not Docker)
- New `packages/server` connects to same DB
- Schema changes via Drizzle migrations
- No data loss, smooth transition

### Decision 6: Drizzle as Single Source of Truth

**Choice:** Keep Drizzle schema, generate Zero schema via drizzle-zero

**Rationale:**
- Single source of truth for types
- Already working in current codebase
- Schema changes propagate automatically
- Postgres-native features (indexes, constraints) stay in Drizzle

**Tradeoff:** Extra generation step after schema changes (automated via script)

---

## Appendix: Code Examples

### A1: Root Layout

```tsx
// routes/__root.tsx
import { Outlet, createRootRoute } from '@tanstack/react-router';
import { RemyZeroProvider } from '../components/providers/zero-provider';
import { AppLayout } from '../components/layout/AppLayout';
import { CommandPalette } from '../components/command/CommandPalette';
import { Toaster } from '../components/ui/sonner';

export const Route = createRootRoute({
  component: () => (
    <RemyZeroProvider>
      <AppLayout>
        <Outlet />
      </AppLayout>
      <CommandPalette />
      <Toaster />
    </RemyZeroProvider>
  ),
});
```

### A2: Thread List Hook

```tsx
// hooks/use-threads.ts
import { useQuery } from '@rocicorp/zero/react';
import { builder } from '../shared/schema';

export function useThreads() {
  const [threads] = useQuery(
    builder.thread
      .where('status', '!=', 'cancelled')
      .orderBy('updatedAt', 'desc')
      .limit(100)
  );
  
  return threads;
}

export function useThread(id: string) {
  const [thread] = useQuery(
    builder.thread
      .where('id', id)
      .related('messages', (q) => q.orderBy('createdAt', 'asc'))
      .related('toolCalls', (q) => q.orderBy('createdAt', 'asc'))
      .one()
  );
  
  return thread;
}
```

### A3: Quick Capture Component

```tsx
// components/tasks/QuickCapture.tsx
import { useState } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { nanoid } from 'nanoid';
import { generateKeyBetween } from 'fractional-indexing';

export function QuickCapture({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const zero = useZero();
  
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    
    const now = Date.now();
    await zero.mutate.task.create({
      id: nanoid(),
      title: title.trim(),
      status: 'inbox',
      priority: 0,
      sortOrder: generateKeyBetween(null, null),
      createdAt: now,
      updatedAt: now,
    });
    
    setTitle('');
    onClose();
  };
  
  return (
    <form onSubmit={handleSubmit} className="p-4">
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What needs to be done?"
        className="w-full bg-transparent text-lg outline-none"
      />
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" onClick={onClose} className="btn-ghost">
          Cancel
        </button>
        <button type="submit" className="btn-primary">
          Add Task
        </button>
      </div>
    </form>
  );
}
```

### A4: Chat Streaming Hook

```tsx
// hooks/use-chat-stream.ts
import { useState, useCallback } from 'react';
import { useZero } from '@rocicorp/zero/react';
import { nanoid } from 'nanoid';

export function useChatStream(threadId: string) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const zero = useZero();
  
  const sendMessage = useCallback(async (content: string) => {
    const now = Date.now();
    
    // Optimistically add user message
    await zero.mutate.message.create({
      id: nanoid(),
      threadId,
      role: 'user',
      content,
      createdAt: now,
    });
    
    setIsStreaming(true);
    setStreamingText('');
    
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId, message: content }),
      });
      
      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');
      
      const decoder = new TextDecoder();
      let fullText = '';
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;
            
            const parsed = JSON.parse(data);
            if (parsed.type === 'delta') {
              fullText += parsed.text;
              setStreamingText(fullText);
            }
          }
        }
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
    }
  }, [threadId, zero]);
  
  return { sendMessage, isStreaming, streamingText };
}
```

---

## References

- [TanStack Start Docs](https://tanstack.com/start)
- [Zero Docs](https://zero.rocicorp.dev)
- [zbugs Example](https://github.com/rocicorp/mono/tree/main/apps/zbugs)
- [Linear Design](https://linear.app)
- [AI SDK Docs](https://ai-sdk.dev)
- [Current Remy Codebase](../packages/)
