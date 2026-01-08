# Zero Sync Migration Guide

> Comprehensive guide for migrating Remy from SQLite/Outbox/Durable Streams to Zero Sync (Postgres + zero-cache)

**Status:** Phase 4 Complete  
**Estimated Effort:** 6-9 weeks  
**Last Updated:** 2026-01-08

### Next Steps (Pick Up Here)

**Phase 5: Cleanup** - Remove legacy sync code and finalize migration

1. **Remove legacy SSE endpoints** from `packages/hub/src/server.ts`:
   - `GET /workers/:workerId/commands` - SSE stream (deprecated)
   - `POST /workers/:workerId/events` - Legacy event handler

2. **Remove StreamManager worker code** from `packages/hub/src/streams/index.ts`:
   - Worker subscription handling (marked @deprecated)
   - Keep client SSE functionality

3. **Remove outbox and durable streams code**:
   - Delete `packages/hub/src/streams/publisher.ts`
   - Delete `packages/hub/src/streams/compaction.ts`
   - Delete `packages/hub/src/streams/snapshots.ts`
   - Delete `packages/hub/src/streams/retention.ts`
   - Delete `packages/hub/src/streams/server.ts`

4. **Update package dependencies**:
   - Remove unused sync-related packages
   - Clean up imports

---

### Progress Summary

| Phase | Status | Notes |
|-------|--------|-------|
| 1. Postgres Setup | ✅ Complete | Schema converted, docker-compose ready |
| 2. zero-cache Setup | ✅ Complete | zero-cache deployed, replicating from Postgres |
| 3. Web Client Migration | ✅ Complete | TanstackDB replaced with Zero React hooks |
| 4. Worker Protocol | ✅ Complete | SSE → HTTP polling |
| 5. Cleanup | ⏳ Not Started | Remove legacy sync code |

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Current Architecture](#2-current-architecture)
3. [Target Architecture](#3-target-architecture)
4. [Zero Sync Overview](#4-zero-sync-overview)
5. [Schema Changes](#5-schema-changes)
6. [Code Migration](#6-code-migration)
7. [Worker Protocol Migration](#7-worker-protocol-migration)
8. [Client Migration](#8-client-migration)
9. [Infrastructure](#9-infrastructure)
10. [Migration Steps](#10-migration-steps)
11. [Cleanup Checklist](#11-cleanup-checklist)
12. [Performance Considerations](#12-performance-considerations)
13. [Gotchas & Decisions](#13-gotchas--decisions)

---

## 1. Executive Summary

### The Problem

Remy currently maintains a complex custom sync layer consisting of:
- **Outbox pattern** for reliable event publishing
- **Durable Streams** for state synchronization
- **SSE (Server-Sent Events)** for real-time worker communication
- **TanstackDB** for client-side reactive state

This architecture works but requires significant maintenance overhead and custom code for:
- Epoch-based compaction
- Snapshot generation
- Stream recovery
- Connection management

### The Solution

Replace the entire sync layer with **Zero Sync** - a production-ready, query-powered sync engine:

```
Current:  SQLite → Outbox → Durable Streams → SSE → TanstackDB
Target:   Postgres → zero-cache → WebSocket → Zero Client
```

### Benefits

| Aspect | Current | With Zero |
|--------|---------|-----------|
| **Sync Code** | ~2000 lines custom | 0 (managed by Zero) |
| **Compaction** | Manual epoch management | Automatic |
| **Client State** | TanstackDB + manual queries | Reactive `useQuery` hooks |
| **Offline Support** | Limited | Built-in |
| **Permissions** | API-level checks | TypeScript in queries |

### Architecture Decision: Hybrid Approach

**Zero for UI sync** (web/TUI clients):
- Reactive queries via WebSocket
- Instant updates when data changes
- Optimistic mutations

**HTTP polling for workers**:
- Simpler connection management
- No sync overhead for task execution
- ~500ms latency acceptable for background tasks

### Estimated Timeline

| Phase | Duration | Description |
|-------|----------|-------------|
| 1. Postgres Migration | 1-2 weeks | SQLite → Postgres, schema conversion |
| 2. zero-cache Setup | 1 week | Deploy zero-cache, implement endpoints |
| 3. Web Client | 2-3 weeks | Replace TanstackDB with Zero |
| 4. Worker Protocol | 1-2 weeks | SSE → HTTP polling |
| 5. Cleanup | 1 week | Remove legacy code, dependencies |
| **Total** | **6-9 weeks** | |

---

## 2. Current Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Current Remy                              │
└─────────────────────────────────────────────────────────────────┘

┌───────────────┐                          ┌──────────────────┐
│  Web Client   │                          │   TUI Client     │
│ (React + TS)  │                          │  (Bun + Ink)     │
└───────┬───────┘                          └────────┬─────────┘
        │                                           │
        │ SSE (events)                              │ SSE (events)
        │ HTTP POST (commands)                      │ HTTP POST
        │                                           │
        ├───────────────────────────────────────────┤
        │                                           │
        ▼                                           ▼
┌────────────────────────────────────────────────────────────────┐
│                     Hub Server (Bun)                            │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────────┐       │
│  │ StreamManager│  │ AI SDK Agent │  │ ApprovalManager │       │
│  │   (SSE)      │  │  (Claude)    │  │                 │       │
│  └──────────────┘  └──────────────┘  └─────────────────┘       │
│         │                  │                    │               │
│         ├──────────────────┴────────────────────┤               │
│         ▼                                       ▼               │
│  ┌──────────────────────────────────────────────────────┐      │
│  │         Database Layer (Drizzle + SQLite)            │      │
│  │  ┌────────┐ ┌─────────┐ ┌────────┐ ┌──────────────┐ │      │
│  │  │threads │ │messages │ │toolCalls│ │ ... 8 more  │ │      │
│  │  └────────┘ └─────────┘ └────────┘ └──────────────┘ │      │
│  │                                                      │      │
│  │  ┌──────────────────────────────────────────────┐   │      │
│  │  │ Outbox Table (Transactional Outbox Pattern) │   │      │
│  │  │  - stream_name, event_json, epoch           │   │      │
│  │  │  - published_at, compacted_at               │   │      │
│  │  └──────────────┬───────────────────────────────┘   │      │
│  └─────────────────┼────────────────────────────────────┘      │
│                    │                                            │
│         ┌──────────▼────────────┐                              │
│         │  OutboxPublisher      │                              │
│         │  (100ms poll)         │                              │
│         └──────────┬────────────┘                              │
└────────────────────┼────────────────────────────────────────────┘
                     │
                     ▼
        ┌────────────────────────────┐
        │  Durable Streams Server    │
        │  (port 7431)               │
        └────────────┬───────────────┘
                     │
            ┌────────┴────────┐
            ▼                 ▼
    ┌──────────────┐  ┌──────────────┐
    │ TanstackDB   │  │ TanstackDB   │
    │ (Web Client) │  │ (TUI Client) │
    └──────────────┘  └──────────────┘

┌────────────────┐
│ Worker Agents  │
│ SSE (commands) │◄──── Hub StreamManager
│ HTTP (events)  ├────► Hub /workers/:id/events
└────────────────┘
```

### Database Schema (17 Tables)

**Business Tables (11):**
| Table | Purpose | Key Fields |
|-------|---------|------------|
| `threads` | Conversation threads | id, title, status, source_type |
| `messages` | Messages in threads | id, thread_id, role, content |
| `toolCalls` | Tool execution requests | id, thread_id, tool, worker_id, status |
| `approvals` | Pending tool approvals | id, call_id, tool, status |
| `workers` | Registered worker agents | id, name, capabilities, status |
| `schedules` | Scheduled tasks | id, name, cron, enabled |
| `scheduleRuns` | Schedule execution history | id, schedule_id, status |
| `clients` | Registered clients | id, name, secret_hash |
| `clientSubscriptions` | Thread subscriptions | client_id, thread_id |
| `sessionMappings` | OpenCode session links | id, thread_id, opencode_session_id |
| `tasks` | Personal task management | id, title, status, priority |
| `settings` | Key-value config | key, value |

**Outbox Tables (3) - TO BE DELETED:**
| Table | Purpose |
|-------|---------|
| `outbox` | Transactional outbox for events |
| `streamManifest` | Stream metadata for compaction |
| `compactionHistory` | Audit log for compactions |

### Outbox Pattern Flow

```
1. Business Logic
   ├─> Write business data (thread, message, etc.)
   ├─> Write outbox event (same transaction)
   └─> Commit atomically

2. Publisher (OutboxPublisher)
   ├─> Poll for unpublished rows (published_at IS NULL)
   ├─> Append to Durable Stream
   ├─> Mark as published (set published_at)
   └─> Repeat (100ms polling interval)

3. Durable Streams
   ├─> Persist events to file-backed storage
   └─> Serve to web clients via SSE

4. Web Client (TanstackDB)
   └─> Consume stream, update reactive collections
```

### SSE Protocol Summary

**Client Events (32 types):**
- Thread lifecycle: `thread.created`, `thread.completed`, `thread.cancelled`, `thread.renamed`, `thread.deleted`
- Messages: `message`
- Tools: `tool.calling`, `tool.result`, `tool.progress`
- Approvals: `approval.requested`
- Streaming: `assistant.streaming.start/delta/end`, `reasoning.start/delta/end`

**Client Commands (13 types):**
- `thread.create`, `thread.subscribe`, `thread.unsubscribe`, `thread.delete`, `thread.cancel`
- `message.send`
- `approval.resolve`
- `settings.get`, `settings.update`
- `tools.list`

**Worker Protocol:**
- Commands (SSE): `tool.call`, `tool.cancel`
- Events (HTTP POST): `register`, `heartbeat`, `tool.result`

---

## 3. Target Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Target Remy (Zero Sync)                   │
└─────────────────────────────────────────────────────────────────┘

                           Zero (Postgres)
                          ┌─────────────────┐
                          │ • threads       │
                          │ • messages      │
                          │ • toolCalls     │◄─── Everyone reads/writes here
                          │ • approvals     │
                          │ • tasks         │
                          └─────────────────┘
                                   ▲
                                   │ Logical Replication
                                   │
                          ┌─────────────────┐
                          │   zero-cache    │
                          │  (SQLite repl)  │
                          │   Port 4848     │
                          └─────────────────┘
                                   ▲
                ┌──────────────────┼──────────────────┐
                │                  │                  │
           ┌────▼────┐        ┌────▼────┐       ┌────▼────┐
           │   Hub   │        │   Web   │       │   TUI   │
           │  (API)  │        │ (Zero)  │       │ (Zero)  │
           └────┬────┘        └─────────┘       └─────────┘
                │
                │ HTTP (polling)
                │
           ┌────▼────┐
           │ Workers │
           │ (HTTP)  │
           └─────────┘
```

### Data Flow

**UI Clients (Web/TUI):**
```
User Action → Zero Mutation (optimistic) → Server Confirms → All clients update
```

**Workers:**
```
Hub assigns task → Worker polls for tasks → Worker executes → Worker submits result
```

### What Changes

| Component | Current | Target |
|-----------|---------|--------|
| Database | SQLite | Postgres |
| Sync Layer | Durable Streams + Outbox | Zero Sync |
| Client State | TanstackDB | Zero Client (IndexedDB) |
| Worker Protocol | SSE + HTTP | HTTP only (polling) |
| Permissions | API middleware | TypeScript in queries |

### What Stays the Same

- **Agent Loop**: AI SDK + Claude integration unchanged
- **Tool Execution**: Worker tool logic unchanged
- **Approval Flow**: Business logic unchanged (just backed by Zero)
- **Scheduling**: Scheduler logic unchanged

---

## 4. Zero Sync Overview

### Core Concepts

**Zero** is a query-powered sync engine that:
- Syncs data to clients **before** it's needed
- Uses **reactive queries** backed by Incremental View Maintenance (IVM)
- Provides **optimistic mutations** with automatic reconciliation

### Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Postgres (Upstream DB)                       │
│                    Source of Truth                              │
└────────────────────┬────────────────────────────────────────────┘
                     │ Logical Replication (wal_level=logical)
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                    zero-cache Server                            │
│  ┌──────────────────┐  ┌────────────────┐  ┌─────────────────┐ │
│  │ Replication Mgr  │  │ View Syncers   │  │ SQLite Replica  │ │
│  └──────────────────┘  └────────────────┘  └─────────────────┘ │
└────────────────────┬────────────────────────────────────────────┘
                     │ WebSocket (row diffs + mutation confirmations)
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Zero Client (Browser/Node.js)                │
│  ┌──────────────────┐  ┌────────────────┐  ┌─────────────────┐ │
│  │ Query Engine     │  │ IndexedDB      │  │ React Hooks     │ │
│  │ (IVM pipeline)   │  │ (Normalized)   │  │ (useQuery)      │ │
│  └──────────────────┘  └────────────────┘  └─────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### Key Features

**Reactive Queries (ZQL):**
```typescript
// Define what data you need
const activeThreads = zql.threads
  .where('status', 'active')
  .related('messages')
  .orderBy('updatedAt', 'desc')
  .limit(50)

// Use in React - automatically re-renders when data changes
const [threads] = useQuery(activeThreads)
```

**Optimistic Mutations:**
```typescript
// Mutation runs on client first (instant UI), then server
await zero.mutate(mutators.threads.create({
  id: nanoid(),
  title: 'New Thread',
  status: 'active'
}))
// If server rejects, client automatically rolls back
```

**Permissions in TypeScript:**
```typescript
// No RLS needed - permissions in query/mutator code
const myTasks = defineQuery(({ ctx: { userId } }) =>
  zql.tasks.where('userId', userId)
)
```

### drizzle-zero Integration

Generates Zero client schemas from Drizzle schemas:

```bash
# Install
bun add -D drizzle-zero

# Generate (add to package.json scripts)
bunx drizzle-zero --input src/db/schema.ts --output src/db/zero-schema.ts
```

---

## 5. Schema Changes

### Current SQLite Schema (Simplified)

```typescript
// packages/hub/src/db/drizzle-schema.ts (current)
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

export const threads = sqliteTable('threads', {
  id: text('id').primaryKey(),
  title: text('title'),
  status: text('status').default('active'),
  // ...
})

export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  stream_name: text('stream_name').notNull(),
  event_json: text('event_json').notNull(),
  // ... TO BE DELETED
})
```

### New Postgres Schema

```typescript
// packages/hub/src/db/zero-schema.ts (new)
import { pgTable, text, boolean, integer, timestamp, jsonb, index } from 'drizzle-orm/pg-core'

// ============================================================================
// TABLES SYNCED TO CLIENTS VIA ZERO
// ============================================================================

export const threads = pgTable('threads', {
  id: text('id').primaryKey(),
  title: text('title'),
  status: text('status').default('active').notNull(),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id'),
  isTitleGenerated: boolean('is_title_generated').default(false),
  toolConfig: jsonb('tool_config'),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
}, (table) => ({
  statusIdx: index('idx_threads_status').on(table.status),
}))

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => threads.id, { onDelete: 'cascade' }),
  role: text('role').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
}, (table) => ({
  threadIdx: index('idx_messages_thread').on(table.threadId, table.createdAt),
}))

export const toolCalls = pgTable('tool_calls', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => threads.id, { onDelete: 'cascade' }),
  tool: text('tool').notNull(),
  arguments: jsonb('arguments').notNull(),
  workerId: text('worker_id'),
  status: text('status').default('pending').notNull(),
  result: jsonb('result'),
  error: jsonb('error'),
  startedAt: timestamp('started_at', { mode: 'string' }),
  completedAt: timestamp('completed_at', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
}, (table) => ({
  statusIdx: index('idx_tool_calls_status').on(table.status),
}))

export const approvals = pgTable('approvals', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => threads.id, { onDelete: 'cascade' }),
  callId: text('call_id').notNull(),
  tool: text('tool').notNull(),
  arguments: jsonb('arguments').notNull(),
  summary: text('summary'),
  status: text('status').default('pending').notNull(),
  decidedBy: text('decided_by'),
  decidedAt: timestamp('decided_at', { mode: 'string' }),
  expiresAt: timestamp('expires_at', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  source: text('source').notNull(),
  sourceId: text('source_id'),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').default('inbox').notNull(),
  priority: integer('priority').default(0),
  dueAt: timestamp('due_at', { mode: 'string' }),
  scheduledAt: timestamp('scheduled_at', { mode: 'string' }),
  project: text('project'),
  tags: jsonb('tags'),
  threadId: text('thread_id').references(() => threads.id, { onDelete: 'set null' }),
  agentActionable: integer('agent_actionable').default(0),
  sortOrder: text('sort_order'),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { mode: 'string' }).notNull().defaultNow(),
})

// ============================================================================
// TABLES NOT SYNCED (server-only)
// ============================================================================

export const workers = pgTable('workers', {
  id: text('id').primaryKey(),
  name: text('name'),
  secretHash: text('secret_hash').notNull(),
  platform: jsonb('platform'),
  capabilities: jsonb('capabilities'),
  tools: jsonb('tools'),
  status: text('status').default('offline').notNull(),
  lastHeartbeat: timestamp('last_heartbeat', { mode: 'string' }),
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

export const schedules = pgTable('schedules', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  cron: text('cron').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  prompt: text('prompt').notNull(),
  // ... rest of schedule fields
  createdAt: timestamp('created_at', { mode: 'string' }).notNull().defaultNow(),
})

// ... other server-only tables: scheduleRuns, clients, clientSubscriptions, sessionMappings, settings
```

### Zero Client Schema (Generated)

```bash
# Generate with drizzle-zero
bunx drizzle-zero --input packages/hub/src/db/zero-schema.ts \
                  --output packages/hub/src/db/zero-client-schema.ts \
                  --format
```

---

## 6. Code Migration

### FILES TO DELETE

| File | Reason |
|------|--------|
| `packages/hub/src/streams/publisher.ts` | OutboxPublisher - replaced by Zero |
| `packages/hub/src/streams/publisher.test.ts` | Tests for deleted code |
| `packages/hub/src/streams/compaction.ts` | Epoch compaction - not needed with Zero |
| `packages/hub/src/streams/snapshots.ts` | Snapshot generation - not needed |
| `packages/hub/src/streams/retention.ts` | Retention policies - not needed |
| `packages/hub/src/streams/server.ts` | Durable Streams server - replaced by zero-cache |
| `packages/hub/src/streams/server.test.ts` | Tests for deleted code |
| `packages/hub/src/db/outbox.test.ts` | Outbox tests |
| `packages/core/src/state/schema.ts` | Durable Streams state schema |
| `packages/core/src/state/index.ts` | State exports |
| `packages/web/src/store/db.ts` | TanstackDB + createStreamDB |

### FILES TO MODIFY

**`packages/hub/src/db/drizzle-schema.ts`:**
- Remove: `outbox`, `streamManifest`, `compactionHistory` tables
- Convert: SQLite types to Postgres types
- Rename to: `zero-schema.ts`

**`packages/hub/src/server.ts`:**
```diff
// Remove outbox publisher startup
- import { OutboxPublisher } from './streams/publisher'
- const publisher = new OutboxPublisher(db, streamClient)
- publisher.start()

// Add Zero endpoints
+ import { zeroQueryHandler, zeroMutateHandler } from './api/zero'
+ app.post('/api/zero/query', zeroQueryHandler)
+ app.post('/api/zero/mutate', zeroMutateHandler)
```

**`packages/hub/src/db/queries/*.ts` (all query files):**
```diff
// Remove outbox inserts from all transactions
db.transaction((tx) => {
  tx.insert(threads).values(threadData).run()
- 
- // Remove this pattern everywhere:
- tx.insert(outbox).values({
-   stream_name: 'state:default',
-   event_json: JSON.stringify(event),
- }).run()
})
```

**`packages/worker/src/stream/connection.ts`:**
- Remove: EventSource SSE connection
- Add: HTTP polling for tasks

**`packages/web/src/store/db.ts`:**
- Remove: `createStreamDB` usage
- Add: Zero client initialization

### NEW FILES TO CREATE

**`packages/hub/src/api/zero.ts`:**
```typescript
import { handleQueryRequest, handleMutateRequest, mustGetQuery, mustGetMutator } from '@rocicorp/zero'
import { queries } from '../zero/queries'
import { mutators } from '../zero/mutators'
import { db } from '../db'

export async function zeroQueryHandler(c: Context) {
  const session = await authenticate(c)
  const ctx = { userId: session.userId, role: session.role }
  
  return handleQueryRequest(
    (name, args) => {
      const query = mustGetQuery(queries, name)
      return query.fn({ args, ctx })
    },
    c.req.raw
  )
}

export async function zeroMutateHandler(c: Context) {
  const session = await authenticate(c)
  const ctx = { userId: session.userId, role: session.role }
  
  return handleMutateRequest(
    dbProvider,
    async (tx, name, args) => {
      const mutator = mustGetMutator(mutators, name)
      await mutator.fn({ tx, args, ctx })
    },
    c.req.raw
  )
}
```

**`packages/hub/src/api/workers.ts`:**
```typescript
import { Hono } from 'hono'
import { db } from '../db'

const workers = new Hono()

// Worker registration
workers.post('/register', async (c) => {
  const { workerId, tools, capabilities, platform } = await c.req.json()
  
  await db.mutate.workers.upsert({
    id: workerId,
    tools: JSON.stringify(tools),
    capabilities: JSON.stringify(capabilities),
    platform: JSON.stringify(platform),
    status: 'online',
    lastHeartbeat: new Date().toISOString(),
  })
  
  return c.json({ success: true })
})

// Worker heartbeat
workers.post('/:id/heartbeat', async (c) => {
  const workerId = c.req.param('id')
  
  await db.execute(`
    UPDATE workers SET status = 'online', last_heartbeat = NOW()
    WHERE id = $1
  `, [workerId])
  
  return c.json({ success: true })
})

// Poll for tasks (with optional long-polling)
workers.get('/:id/poll-tasks', async (c) => {
  const workerId = c.req.param('id')
  const timeout = 30000 // 30s long-poll
  const startTime = Date.now()
  
  while (Date.now() - startTime < timeout) {
    const tasks = await db.query(`
      SELECT id, tool, arguments, created_at
      FROM tool_calls
      WHERE worker_id = $1 AND status = 'pending'
      ORDER BY created_at ASC
      LIMIT 10
    `, [workerId])
    
    if (tasks.length > 0) {
      // Mark as running
      await db.execute(`
        UPDATE tool_calls SET status = 'running', started_at = NOW()
        WHERE id = ANY($1)
      `, [tasks.map(t => t.id)])
      
      return c.json({ tasks })
    }
    
    await new Promise(r => setTimeout(r, 1000))
  }
  
  return c.json({ tasks: [] })
})

// Submit result
workers.post('/:id/submit-result', async (c) => {
  const { callId, result, error } = await c.req.json()
  
  await db.mutate.toolCalls.update({
    id: callId,
    status: error ? 'failed' : 'completed',
    result: JSON.stringify(result),
    error: error ? JSON.stringify(error) : null,
    completedAt: new Date().toISOString(),
  })
  
  return c.json({ success: true })
})

export default workers
```

**`packages/web/src/store/zero.ts`:**
```typescript
import { Zero, ZeroProvider } from '@rocicorp/zero/react'
import { schema, zql } from './zero-schema'

const zero = new Zero({
  schema,
  cacheURL: import.meta.env.VITE_ZERO_CACHE_URL,
  userID: 'user-id', // from auth
})

export { zero, zql, ZeroProvider }
```

---

## 7. Worker Protocol Migration

### Before (SSE + HTTP)

```typescript
// packages/worker/src/stream/connection.ts (current)
class HubConnection {
  private eventSource: EventSource
  
  async connect() {
    // SSE for receiving commands
    this.eventSource = new EventSource(
      `${this.hubUrl}/workers/${this.workerId}/commands?auth=${this.secret}`
    )
    
    this.eventSource.addEventListener('tool.call', (event) => {
      const data = JSON.parse(event.data)
      this.executeTask(data)
    })
    
    this.eventSource.addEventListener('tool.cancel', (event) => {
      const data = JSON.parse(event.data)
      this.cancelTask(data.callId)
    })
  }
  
  async sendResult(callId: string, result: any) {
    // HTTP for sending results
    await fetch(`${this.hubUrl}/workers/${this.workerId}/events`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.secret}` },
      body: JSON.stringify({ type: 'tool.result', callId, result })
    })
  }
}
```

**Latency:** 1-10ms (SSE push)

### After (HTTP Polling)

```typescript
// packages/worker/src/stream/connection.ts (new)
class HubConnection {
  private pollInterval = 5000 // 5s regular poll, or use long-polling
  private running = false
  
  async start() {
    await this.register()
    this.running = true
    this.pollLoop()
    this.heartbeatLoop()
  }
  
  private async register() {
    await fetch(`${this.hubUrl}/api/workers/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.secret}`
      },
      body: JSON.stringify({
        workerId: this.workerId,
        tools: this.tools,
        capabilities: this.capabilities
      })
    })
  }
  
  private async pollLoop() {
    while (this.running) {
      try {
        const response = await fetch(
          `${this.hubUrl}/api/workers/${this.workerId}/poll-tasks`,
          { headers: { Authorization: `Bearer ${this.secret}` } }
        )
        
        const { tasks } = await response.json()
        
        for (const task of tasks) {
          await this.executeTask(task)
        }
      } catch (error) {
        console.error('Poll error:', error)
      }
      
      await new Promise(r => setTimeout(r, this.pollInterval))
    }
  }
  
  private async heartbeatLoop() {
    while (this.running) {
      await fetch(`${this.hubUrl}/api/workers/${this.workerId}/heartbeat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.secret}` }
      })
      await new Promise(r => setTimeout(r, 30000))
    }
  }
  
  async submitResult(callId: string, result: any, error?: any) {
    await fetch(`${this.hubUrl}/api/workers/${this.workerId}/submit-result`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.secret}`
      },
      body: JSON.stringify({ callId, result, error })
    })
  }
}
```

**Latency:** ~500ms with long-polling (acceptable for background tasks)

### Comparison

| Aspect | SSE (Before) | HTTP Polling (After) |
|--------|--------------|---------------------|
| Task Assignment Latency | 1-10ms | ~500ms (long-poll) |
| Connection | Persistent SSE | Periodic HTTP |
| Reconnection | EventSource auto | Simple retry |
| Complexity | Higher (SSE handling) | Lower (just HTTP) |
| Resource Usage | 1 connection/worker | Periodic requests |

---

## 8. Client Migration

### Before (TanstackDB + Durable Streams)

```typescript
// packages/web/src/store/db.ts (current)
import { createStreamDB } from '@tanstack/db'
import { stateSchema } from '@remy/core/state'

const db = createStreamDB({
  streamOptions: {
    url: getStreamUrl(), // http://localhost:7431/state:default
    contentType: 'application/json',
    onError: async (error) => {
      if (error.status === 410) {
        return { params: { offset: '-1' } }
      }
      throw error
    }
  },
  state: stateSchema,
})

// Usage in components
function ThreadList() {
  const threads = db.collections.threads.useQuery()
  // Manual filtering and sorting
  const activeThreads = threads.filter(t => t.status === 'active')
  return activeThreads.map(t => <Thread key={t.id} thread={t} />)
}
```

### After (Zero React Hooks)

```typescript
// packages/web/src/store/zero.ts (new)
import { ZeroProvider, useQuery } from '@rocicorp/zero/react'
import { schema, zql } from './zero-client-schema'

// Provider setup
function App() {
  const { userId, token } = useAuth()
  
  return (
    <ZeroProvider
      cacheURL={import.meta.env.VITE_ZERO_CACHE_URL}
      userID={userId}
      schema={schema}
      auth={token}
    >
      <AppContent />
    </ZeroProvider>
  )
}

// Usage in components - much cleaner!
function ThreadList() {
  const [threads] = useQuery(
    zql.threads
      .where('status', 'active')
      .related('messages')
      .orderBy('updatedAt', 'desc')
      .limit(50)
  )
  
  return threads.map(t => <Thread key={t.id} thread={t} />)
}

// Mutations with optimistic updates
function CreateThread() {
  const zero = useZero()
  
  const handleCreate = async () => {
    // Instant UI update, then server sync
    await zero.mutate(mutators.threads.create({
      id: nanoid(),
      title: 'New Thread',
      status: 'active'
    }))
  }
  
  return <button onClick={handleCreate}>Create Thread</button>
}
```

### Key Differences

| Aspect | TanstackDB | Zero |
|--------|------------|------|
| **Queries** | Manual filter/sort | Declarative ZQL |
| **Relationships** | Manual joins | `.related('messages')` |
| **Updates** | Push from stream | Reactive IVM |
| **Mutations** | HTTP API calls | Optimistic mutations |
| **Offline** | Limited | Built-in sync |

---

## 9. Infrastructure

### Docker Compose

```yaml
# docker-compose.yml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: remy-postgres
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-remy}
      POSTGRES_USER: ${POSTGRES_USER:-postgres}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-password}
    ports:
      - "${POSTGRES_PORT:-5432}:5432"
    volumes:
      - postgres-data:/var/lib/postgresql/data
    # CRITICAL: wal_level=logical required for Zero
    command: postgres -c wal_level=logical
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5

  zero-cache:
    image: rocicorp/zero:0.25.7
    container_name: remy-zero-cache
    ports:
      - "${ZERO_PORT:-4848}:4848"
    environment:
      ZERO_UPSTREAM_DB: postgresql://postgres:password@postgres:5432/remy
      ZERO_REPLICA_FILE: /data/zero.db
      ZERO_ADMIN_PASSWORD: ${ZERO_ADMIN_PASSWORD:-changeme}
      ZERO_QUERY_URL: http://hub:3000/api/zero/query
      ZERO_MUTATE_URL: http://hub:3000/api/zero/mutate
      ZERO_QUERY_FORWARD_COOKIES: "true"
      ZERO_MUTATE_FORWARD_COOKIES: "true"
    volumes:
      - zero-data:/data
    depends_on:
      postgres:
        condition: service_healthy
      hub:
        condition: service_started

  hub:
    build:
      context: .
      dockerfile: packages/hub/Dockerfile
    container_name: remy-hub
    ports:
      - "${HUB_PORT:-3000}:3000"
    environment:
      DATABASE_URL: postgresql://postgres:password@postgres:5432/remy
      JWT_SECRET: ${JWT_SECRET:-change-me}
      ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY:-}
    depends_on:
      postgres:
        condition: service_healthy

  web:
    build:
      context: .
      dockerfile: packages/web/Dockerfile
    container_name: remy-web
    ports:
      - "${WEB_PORT:-8080}:8080"
    environment:
      VITE_HUB_URL: http://localhost:3000
      VITE_ZERO_CACHE_URL: http://localhost:4848
    depends_on:
      - hub
      - zero-cache

volumes:
  postgres-data:
  zero-data:
```

### Makefile Commands

```makefile
# Makefile additions

.PHONY: zero-dev zero-prod zero-stop zero-logs zero-clean db-migrate

# Start development stack
zero-dev:
	docker-compose up -d
	@echo "Services:"
	@echo "  Postgres:    http://localhost:5432"
	@echo "  Zero Cache:  http://localhost:4848"
	@echo "  Hub API:     http://localhost:3000"
	@echo "  Web UI:      http://localhost:8080"

# Start production stack
zero-prod:
	docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# Stop stack
zero-stop:
	docker-compose down

# View logs
zero-logs:
	docker-compose logs -f

# Clean (remove volumes)
zero-clean:
	docker-compose down -v

# Run database migrations
db-migrate:
	docker-compose exec hub bun run db:migrate
```

### Environment Variables

```bash
# .env.example

# Postgres
POSTGRES_DB=remy
POSTGRES_USER=postgres
POSTGRES_PASSWORD=change-me-in-production
POSTGRES_PORT=5432

# Zero Cache
ZERO_PORT=4848
ZERO_ADMIN_PASSWORD=change-me-in-production

# Hub
HUB_PORT=3000
JWT_SECRET=change-me-in-production
ANTHROPIC_API_KEY=

# Web
WEB_PORT=8080
VITE_HUB_URL=http://localhost:3000
VITE_ZERO_CACHE_URL=http://localhost:4848
```

---

## 10. Migration Steps

### Pre-Migration Checklist

- [x] Review and understand current architecture
- [ ] Backup SQLite database
- [ ] Document custom outbox queries
- [ ] Test Zero in isolated environment

### Phase 1: Postgres Setup (Week 1-2) ✅ COMPLETE

**Completed 2026-01-07:**

- [x] Add dependencies: `@rocicorp/zero`, `postgres`, `drizzle-zero`
- [x] Create `docker-compose.yml` with Postgres 16 (wal_level=logical) and zero-cache
- [x] Create `.env.example` with Postgres and Zero configuration
- [x] Convert `packages/hub/src/db/drizzle-schema.ts` from SQLite to Postgres
  - Changed imports from `drizzle-orm/sqlite-core` to `drizzle-orm/pg-core`
  - Converted `sqliteTable` to `pgTable`
  - Updated types: `integer` → `integer`, `text` → `text`, added `timestamp`, `jsonb`, `boolean`
  - Removed legacy sync tables: `outbox`, `streamManifest`, `compactionHistory`
- [x] Create `packages/hub/src/db/drizzle-client-pg.ts` for Postgres connection
- [x] Update `packages/hub/src/db/index.ts` with dual SQLite/Postgres support
- [x] Create `packages/hub/drizzle.config.ts` for drizzle-kit migrations
- [x] Add scripts: `db:generate`, `db:migrate`, `db:push`, `db:studio`

**Remaining Phase 1 tasks (optional, can do during Phase 2):**

- [ ] Run initial migration with `bun run db:generate && bun run db:push`
- [ ] Export SQLite data (if migrating existing data)
- [ ] Import to Postgres (if migrating existing data)
- [ ] Verify data integrity

### Phase 2: zero-cache Setup (Week 2-3) ✅ COMPLETE

**Completed 2026-01-07:**

- [x] Deploy zero-cache container (rocicorp/zero:0.25.7)
- [x] Verify zero-cache connects to Postgres via logical replication
- [x] Generate Zero client schema (`packages/hub/src/db/zero-schema.generated.ts`)
- [x] Implement `/api/zero/query` endpoint (`packages/hub/src/api/zero.ts`)
- [x] Implement `/api/zero/mutate` endpoint (`packages/hub/src/api/zero.ts`)
- [x] Wire up endpoints in `packages/hub/src/server.ts`
- [x] Convert all hub code from SQLite to Postgres async patterns
- [x] Remove outbox pattern from all business logic
- [x] Stub deprecated streams/ module (publisher, retention, snapshots, compaction)

**Infrastructure:**
```bash
# Start both Postgres and zero-cache
docker-compose up -d postgres zero-cache

# Verify status
docker-compose ps
# remy-postgres     Up (healthy)   5432
# remy-zero-cache   Up             4848

# Check zero-cache logs
docker-compose logs zero-cache
# "started replication stream" - confirms connection to Postgres
# "zero-cache ready" - confirms zero-cache is operational
```

**Type Errors:**
- 16 non-test errors remain (pre-existing AI SDK and crypto issues, NOT migration-related)
- 61 test file errors (tests need Postgres test infrastructure)

**Key Files Modified/Created:**
```
packages/hub/src/db/drizzle-schema.ts       # Converted SQLite → Postgres
packages/hub/src/db/drizzle-client.ts       # Postgres connection
packages/hub/src/db/zero-schema.generated.ts # NEW - Zero client schema
packages/hub/src/api/zero.ts                # NEW - Zero API endpoints
packages/hub/src/server.ts                  # Added Zero routes, removed outbox
packages/hub/src/registry/workers.ts        # Rewritten for Postgres async
packages/hub/src/scheduler/index.ts         # Converted to Postgres async
packages/hub/src/scheduler/sync.ts          # Converted to Postgres async
packages/hub/src/streams/publisher.ts       # Stubbed (deprecated)
packages/hub/src/streams/retention.ts       # Stubbed (deprecated)
packages/hub/src/streams/snapshots.ts       # Stubbed (deprecated)
packages/hub/src/streams/compaction.ts      # Stubbed (deprecated)
packages/hub/src/db/queries/*.ts            # All converted to Postgres async
docker-compose.yml                          # Updated for local dev
```

### Phase 3: Web Client Migration (Week 3-5) ✅ COMPLETE

**Completed 2026-01-07:**

- [x] Add Zero dependencies (`@rocicorp/zero@0.25.7` to packages/web)
- [x] Create Zero client store (`packages/web/src/store/zero.tsx`)
  - Zero client instance with `VITE_ZERO_CACHE_URL` env var
  - `ZeroProvider` context component
  - `useZero()` and `useQuery()` hooks exported
- [x] Add ZeroProvider to app root (`packages/web/src/routes/__root.tsx`)
- [x] Migrate all store hooks to Zero (`packages/web/src/store/index.tsx`):
  - `useThreads()` - threads list with ordering
  - `useThread(id)` - single thread query
  - `useThreadMessages(threadId)` - messages by thread
  - `useTasks()` - task list query  
  - `useTask(id)` - single task query
  - `useApprovals()` - pending approvals
- [x] Remove legacy TanstackDB code:
  - Deleted `packages/web/src/store/db.ts`
  - Deleted `packages/web/src/components/StreamDBLoader.tsx`
  - Removed `@tanstack/db`, `@tanstack/react-db`, `@durable-streams/client`, `@durable-streams/state` from package.json
- [x] Verify app builds successfully

**Key Files Modified/Created:**
```
packages/web/package.json              # Added @rocicorp/zero, removed legacy deps
packages/web/src/store/zero.tsx        # NEW - Zero client + provider
packages/web/src/store/index.tsx       # Rewritten - all hooks use Zero
packages/web/src/routes/__root.tsx     # Added ZeroProvider wrapper
packages/web/src/store/db.ts           # DELETED
packages/web/src/components/StreamDBLoader.tsx  # DELETED
```

**Type Conversions:**
- Snake_case → camelCase field mapping for Zero schema
- Number timestamps → Date objects
- Proper handling of nullable fields

### Phase 4: Worker Protocol Migration (Week 5-6)

- [ ] Implement HTTP worker API endpoints
- [ ] Update worker connection class
- [ ] Test worker registration
- [ ] Test task polling
- [ ] Test result submission
- [ ] Test reconnection
- [ ] Remove SSE worker code

### Phase 5: Cleanup (Week 7)

- [ ] Delete outbox tables
- [ ] Delete Durable Streams code
- [ ] Delete StreamManager
- [ ] Remove legacy dependencies
- [ ] Update documentation
- [ ] Final testing

### Post-Migration Checklist

- [ ] All tests passing
- [ ] Performance benchmarks acceptable
- [ ] Monitoring/alerting configured
- [ ] Rollback plan documented

---

## 11. Cleanup Checklist

### Files to Delete

```
packages/hub/src/streams/
├── publisher.ts          # STUBBED (Phase 2) - can delete
├── publisher.test.ts     # DELETE
├── compaction.ts         # STUBBED (Phase 2) - can delete
├── snapshots.ts          # STUBBED (Phase 2) - can delete
├── retention.ts          # STUBBED (Phase 2) - can delete
├── server.ts             # DELETE
└── server.test.ts        # DELETE

packages/hub/src/db/
└── outbox.test.ts        # DELETE

packages/core/src/state/
├── schema.ts             # DELETE
└── index.ts              # DELETE

packages/web/src/store/
└── db.ts                 # ✅ DELETED (Phase 3)

packages/web/src/components/
└── StreamDBLoader.tsx    # ✅ DELETED (Phase 3)
```

### Dependencies to Remove

**packages/web/package.json:** (✅ Done in Phase 3)
```json
{
  "dependencies": {
    "@durable-streams/client": "✅ REMOVED",
    "@durable-streams/state": "✅ REMOVED",
    "@tanstack/db": "✅ REMOVED",
    "@tanstack/react-db": "✅ REMOVED"
  }
}
```

**packages/hub/package.json:** (Phase 5)
```json
{
  "dependencies": {
    "@durable-streams/server": "REMOVE",
    "better-sqlite3": "REMOVE"
  }
}
```

### Dependencies to Add

**package.json additions:**
```json
{
  "dependencies": {
    "@rocicorp/zero": "^0.25.7",
    "postgres": "^3.4.3"
  },
  "devDependencies": {
    "drizzle-zero": "^0.1.0"
  }
}
```

### Database Tables to Drop

```sql
DROP TABLE IF EXISTS outbox;
DROP TABLE IF EXISTS stream_manifest;
DROP TABLE IF EXISTS compaction_history;
```

---

## 12. Performance Considerations

### Latency Comparison

| Operation | Current | With Zero | Change |
|-----------|---------|-----------|--------|
| UI Update | ~50-100ms | ~10-50ms | **Faster** |
| Worker Task Assignment | 1-10ms | ~500ms | Slower (acceptable) |
| Message Send | ~100ms | ~50ms | **Faster** |
| Approval Flow | ~150ms | ~50ms | **Faster** |

### Optimizations

**Query Efficiency:**
```typescript
// Preload common queries at app startup
zero.preload(
  zql.threads.where('status', 'active').limit(50),
  { ttl: 'none' } // Keep in cache indefinitely
)
```

**Connection Management:**
```typescript
// Use sticky sessions for zero-cache (recommended)
// Load balancer config: session affinity on userID cookie
```

**Database Indexes:**
```sql
-- Add Postgres indexes for common Zero queries
CREATE INDEX idx_threads_status_updated ON threads(status, updated_at DESC);
CREATE INDEX idx_messages_thread_created ON messages(thread_id, created_at);
CREATE INDEX idx_tool_calls_status ON tool_calls(status) WHERE status = 'pending';
```

### Monitoring

**Zero Cache Metrics:**
```bash
# View stats
curl -u admin:$ZERO_ADMIN_PASSWORD http://localhost:4848/statz | jq

# Key metrics to watch:
# - Replication lag (ms)
# - Active connections
# - Query hydration time
# - IVM advancement rate
```

---

## 13. Gotchas & Decisions

### Known Limitations

1. **No SSR Support**
   - Zero requires IndexedDB (browser only)
   - Use client-only rendering patterns

2. **Primary Keys Must Be GUIDs**
   - Auto-increment IDs cause optimistic conflicts
   - Use `nanoid()` or `uuid()` for all IDs

3. **JSON Column Queries Limited**
   - Can sync JSON columns but limited query operators
   - Use triggers for complex JSON transformations

4. **Cookie Auth Requires Subdomain**
   - Set `Domain=.example.com` for cookies
   - Or use `Authorization` header

### Architecture Decisions

**Decision 1: Hybrid Worker Protocol**
- **Chosen:** HTTP polling for workers, Zero for UI
- **Rationale:** Workers don't benefit from sync (no UI), simpler implementation
- **Tradeoff:** Higher task latency (500ms vs 10ms), but acceptable for background work

**Decision 2: Partial Table Sync**
- **Chosen:** Only sync threads, messages, toolCalls, approvals, tasks
- **Rationale:** Workers, schedules, etc. are server-only concerns
- **Tradeoff:** Reduced sync payload, better privacy, slightly more complex permissions

**Decision 3: Keep Existing SSE for Streaming**
- **Chosen:** Keep SSE for LLM token streaming (assistant.streaming.*)
- **Rationale:** Zero is for state sync, not real-time streaming
- **Tradeoff:** Two protocols (Zero + SSE), but each is purpose-fit

### Rollback Plan

If migration fails:
1. Keep SQLite database backup
2. Maintain dual-write capability during transition (optional)
3. Feature flag to switch between protocols
4. Keep legacy code branch for 1 month post-migration

---

## 14. Known Issues & Technical Debt

> **Audit performed:** 2026-01-08 after Phase 3 completion

### CRITICAL (Must Fix Before Production)

| Issue | Location | Description |
|-------|----------|-------------|
| Hardcoded User ID | `packages/hub/src/api/zero.ts:32` | `userID: 'web-client'` - all Zero queries use same user context |
| Hardcoded User ID | `packages/web/src/store/zero.tsx:32` | Same hardcoded ID in client |
| Placeholder Secret | `packages/hub/src/server.ts:1125` | `secretHash || 'placeholder'` allows insecure worker registration |
| MCP Placeholder IDs | `packages/hub/src/mcp/server.ts:142-143` | `'mcp_thread'` and `'mcp_client'` placeholder IDs |

**Impact:** No per-user data isolation, security vulnerability  
**Fix:** Implement proper authentication before production use

### HIGH (Deprecated Stubs Still Exported)

| Issue | Location | Description |
|-------|----------|-------------|
| OutboxPublisher stub | `packages/hub/src/streams/publisher.ts:69-107` | No-op class still exported |
| compactStream stub | `packages/hub/src/streams/compaction.ts:69-79` | Throws CompactionError |
| generateSnapshot stub | `packages/hub/src/streams/snapshots.ts:51-57` | Returns empty array |
| shouldCompact stub | `packages/hub/src/streams/retention.ts:108-116` | Always returns false |
| tasks.cleanup stub | `packages/hub/src/scheduler/functions/index.ts:148-164` | Returns `{ deletedCount: 0 }` |

**Impact:** Code using these functions silently fails  
**Fix:** Delete in Phase 5 cleanup or throw explicit deprecation errors

### MEDIUM (Misleading TODOs)

The following TODO comments reference "restore outbox pattern" but Zero Sync replaces this:

- `packages/hub/src/db/queries/threads.ts:101, 185, 224`
- `packages/hub/src/db/queries/tool-calls.ts:93, 208, 240`
- `packages/hub/src/db/queries/tasks.ts:171, 261, 291`
- `packages/hub/src/db/queries/schedules.ts:218, 309, 340`

**Fix:** Remove these TODOs in Phase 5 - Zero Sync via Postgres replication replaces the outbox pattern

### LOW (Console Logs & Type Safety)

- Debug `console.log` statements throughout `packages/hub/src/api/zero.ts`, `packages/web/src/store/index.tsx`
- `any` types in Zero row transformations (`packages/web/src/store/index.tsx:25, 42, 55`)
- Deprecated store functions still exported (`initializeStore`, `insertThread`, etc.)

**Fix:** Address during tech debt cleanup

### Recommended Fix Order

1. **Before Production:** Implement auth, fix hardcoded user IDs
2. **Phase 5 Cleanup:** Remove deprecated stream exports, delete misleading TODOs
3. **Tech Debt Sprint:** Replace console.log with proper logging, fix `any` types

---

## Summary

This migration replaces Remy's custom sync infrastructure with Zero Sync:

| Before | After |
|--------|-------|
| SQLite | Postgres |
| Outbox + Durable Streams | zero-cache |
| TanstackDB | Zero Client |
| SSE for workers | HTTP polling |
| ~2000 lines custom sync | 0 (managed) |

**Total Effort:** 6-9 weeks  
**Risk Level:** Medium (well-researched, staged rollout)  
**Benefit:** Significantly reduced maintenance, better DX, production-ready sync

---

*Document generated: 2026-01-07*  
*Research sessions: 5*  
*Total analysis: ~4 hours*
