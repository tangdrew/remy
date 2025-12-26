# Migration Plan: Hub State Sync via Durable Streams + State Protocol + Drizzle + TanStack DB

## Executive Summary

This document outlines a complete migration from the current LiveStore-based architecture to the new design using the official **Durable Streams** protocol and **@durable-streams/state** package with TanStack DB integration.

**Key Changes:**
1. **Database**: LiveStore → Drizzle ORM with SQLite
2. **Stream Server**: Custom sync → Durable Streams protocol (official implementation)
3. **Client State**: LiveStore → `@durable-streams/state` with `createStreamDB` + TanStack DB
4. **Streaming**: LiveStore events → State Protocol change events

**Key Insight**: The `@durable-streams/state` package provides `createStreamDB()` which creates TanStack DB collections backed by a durable stream. This handles all the complexity of sync, reactive queries, and optimistic updates automatically.

---

## Current Architecture Analysis

### What We Have Today

```
┌─────────────────────────────────────────────────────────────────────────┐
│                              HUB (Bun)                                   │
│                                                                         │
│  ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐     │
│  │   LiveStore     │    │   Hono Server   │    │  StreamManager  │     │
│  │  (event-sourced │    │  (HTTP + SSE)   │    │  (SSE pub/sub)  │     │
│  │   SQLite)       │    │                 │    │                 │     │
│  └─────────────────┘    └─────────────────┘    └─────────────────┘     │
│           │                     │                       │               │
│           │    ┌────────────────┴────────────────┐      │               │
│           │    │         sync-server.ts          │      │               │
│           │    │  (reads LiveStore eventlog)     │      │               │
│           │    └─────────────────────────────────┘      │               │
└───────────┼─────────────────────┼───────────────────────┼───────────────┘
            │                     │                       │
            ▼                     ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Web Client    │    │   TUI Client    │    │    Workers      │
│                 │    │                 │    │                 │
│  LiveStore      │    │  LiveStore      │    │  SSE + HTTP     │
│  (OPFS + sync)  │    │  (FS + sync)    │    │  (no LiveStore) │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

### Current Dependencies

**Hub (`packages/hub`)**:
- `@livestore/livestore` - Event sourcing + materialized views
- `hono` - HTTP server
- `ai` - Vercel AI SDK 6 for LLM
- `effect` - For sync backend

**Web Client (`packages/web`)**:
- `@livestore/adapter-web` - Browser-side LiveStore
- `@livestore/react` - React bindings
- `@tanstack/react-router` - Routing (keep)

**TUI Client (`packages/client`)**:
- `@livestore/adapter-node` - Node-side LiveStore
- `ink` - React for terminals

---

## Target Architecture

### New Design with Durable Streams

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              HUB (Bun)                                       │
│                                                                             │
│  ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────────────┐  │
│  │  Drizzle ORM    │    │  Outbox Table   │    │  Durable Streams Server │  │
│  │  (SQLite)       │───▶│  (same SQLite)  │───▶│  (@durable-streams/     │  │
│  │                 │    │                 │    │   server or Caddy)      │  │
│  │  Business       │    │  Reliable       │    │                         │  │
│  │  Tables         │    │  Event Pub      │    │  state:workspace:{id}   │  │
│  └─────────────────┘    └─────────────────┘    └─────────────────────────┘  │
│           │                     │                        │                  │
│  ┌────────┴────────┐    ┌───────┴───────┐               │                  │
│  │  Command API    │    │   Publisher   │               │                  │
│  │  (Hono)         │    │   Loop        │               │                  │
│  └─────────────────┘    └───────────────┘               │                  │
│                                                          │                  │
└──────────────────────────────────────────────────────────┼──────────────────┘
                                                           │
         ┌─────────────────────────────────────────────────┼─────────────────┐
         │                                                 │                 │
         ▼                                                 ▼                 ▼
┌─────────────────────┐                       ┌─────────────────┐  ┌─────────────┐
│     Web Client      │                       │   TUI Client    │  │   Workers   │
│                     │                       │                 │  │             │
│  @durable-streams/  │                       │  @durable-      │  │  SSE + HTTP │
│  state              │                       │  streams/state  │  │  (unchanged)│
│  + createStreamDB() │                       │  + createStream │  │             │
│  + TanStack DB      │                       │  DB()           │  │             │
│  + useLiveQuery()   │                       │                 │  │             │
└─────────────────────┘                       └─────────────────┘  └─────────────┘
```

### Key Components

1. **Drizzle ORM**: Type-safe SQLite access for hub business tables
2. **Outbox Table**: Reliable event publication in same transaction as business writes
3. **Durable Streams Server**: Official protocol implementation (Caddy-based binary or Node.js)
4. **State Protocol**: Standard event format via `@durable-streams/state`
5. **`createStreamDB()`**: Creates TanStack DB collections backed by durable streams
6. **`useLiveQuery()`**: Reactive queries with differential dataflow

---

## Implementation Plan

### Phase 1: Install Durable Streams Server

**Goal**: Set up the official Durable Streams server for development.

#### 1.1 Download Durable Streams Server Binary

```bash
# Download from https://github.com/durable-streams/durable-streams/releases
# Or use the Node.js reference server:
bun add @durable-streams/server
```

#### 1.2 Create Hub Stream Server Integration

The hub can either:
1. **Option A**: Run the Caddy-based binary as a sidecar process
2. **Option B**: Embed the Node.js reference server
3. **Option C**: Use the Caddy binary in dev, hosted service in prod

For simplicity, we'll use **Option B** (embedded Node.js server):

**New file: `packages/hub/src/streams/server.ts`**

```typescript
import { createServer } from '@durable-streams/server';

export interface StreamServerOptions {
  port?: number;
  dataDir: string;
}

export async function startStreamServer(options: StreamServerOptions) {
  const { port = 4437, dataDir } = options;
  
  const server = await createServer({
    port,
    storage: {
      type: 'sqlite',
      path: `${dataDir}/streams.db`,
    },
  });
  
  console.log(`[streams] Durable Streams server listening on port ${port}`);
  
  return server;
}
```

---

### Phase 2: Hub Database Migration (Drizzle)

**Goal**: Replace LiveStore with Drizzle ORM while maintaining the same table structure.

#### 2.1 Install Drizzle Dependencies

```bash
# In packages/hub
bun add drizzle-orm better-sqlite3
bun add -D drizzle-kit @types/better-sqlite3
```

#### 2.2 Create Drizzle Schema

**New file: `packages/hub/src/db/schema.ts`**

```typescript
import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ============================================================================
// BUSINESS TABLES
// ============================================================================

export const threads = sqliteTable('threads', {
  id: text('id').primaryKey(),
  title: text('title'),
  status: text('status').default('active').notNull(),
  source_type: text('source_type').notNull(),
  source_id: text('source_id'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  created_at: text('created_at').notNull(),
});

export const toolCalls = sqliteTable('tool_calls', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  tool: text('tool').notNull(),
  arguments: text('arguments').notNull(), // JSON
  worker_id: text('worker_id'),
  status: text('status').default('pending').notNull(),
  result: text('result'), // JSON
  error: text('error'), // JSON
  started_at: text('started_at'),
  completed_at: text('completed_at'),
  created_at: text('created_at').notNull(),
});

export const approvals = sqliteTable('approvals', {
  id: text('id').primaryKey(),
  thread_id: text('thread_id').notNull(),
  call_id: text('call_id').notNull(),
  tool: text('tool').notNull(),
  arguments: text('arguments').notNull(), // JSON
  summary: text('summary'),
  status: text('status').default('pending').notNull(),
  decided_by: text('decided_by'),
  decided_at: text('decided_at'),
  expires_at: text('expires_at'),
  created_at: text('created_at').notNull(),
});

export const workers = sqliteTable('workers', {
  id: text('id').primaryKey(),
  name: text('name'),
  secret_hash: text('secret_hash').notNull(),
  platform: text('platform'), // JSON
  capabilities: text('capabilities'), // JSON array
  tools: text('tools'), // JSON
  status: text('status').default('offline').notNull(),
  last_heartbeat: text('last_heartbeat'),
  created_at: text('created_at').notNull(),
});

export const schedules = sqliteTable('schedules', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  cron: text('cron').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).default(true).notNull(),
  prompt: text('prompt').notNull(),
  thread_title_template: text('thread_title_template'),
  allowed_tools: text('allowed_tools'), // JSON array
  next_run_at: text('next_run_at'),
  last_run_at: text('last_run_at'),
  created_at: text('created_at').notNull(),
});

// ============================================================================
// OUTBOX TABLE (for reliable event publication)
// ============================================================================

export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  stream_name: text('stream_name').notNull(),
  event_json: text('event_json').notNull(),
  txid: text('txid'),
  created_at: text('created_at').notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  published_at: text('published_at'),
}, (table) => ({
  unpublishedIdx: index('idx_outbox_unpublished').on(table.stream_name, table.id),
}));
```

#### 2.3 Create Database Client

**New file: `packages/hub/src/db/index.ts`**

```typescript
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import * as schema from './schema';

export function createDatabase(dbPath: string) {
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  
  return drizzle(sqlite, { schema });
}

export type HubDatabase = ReturnType<typeof createDatabase>;
export * from './schema';
```

---

### Phase 3: State Schema Definition

**Goal**: Define the State Protocol schema that will be shared between hub and clients.

#### 3.1 Create Shared State Schema

**New file: `packages/core/src/state/schema.ts`**

```typescript
import { createStateSchema } from '@durable-streams/state';
import { z } from 'zod';

// ============================================================================
// Zod Schemas (Standard Schema compatible)
// ============================================================================

export const threadSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  status: z.string(),
  source_type: z.string(),
  source_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const messageSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  role: z.string(),
  content: z.string(),
  created_at: z.string(),
});

export const toolCallSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  tool: z.string(),
  arguments: z.string(),
  worker_id: z.string().nullable(),
  status: z.string(),
  result: z.string().nullable(),
  error: z.string().nullable(),
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  created_at: z.string(),
});

export const approvalSchema = z.object({
  id: z.string(),
  thread_id: z.string(),
  call_id: z.string(),
  tool: z.string(),
  arguments: z.string(),
  summary: z.string().nullable(),
  status: z.string(),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
});

export const workerSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  platform: z.string().nullable(),
  capabilities: z.string().nullable(),
  tools: z.string().nullable(),
  status: z.string(),
  last_heartbeat: z.string().nullable(),
  created_at: z.string(),
});

export const scheduleSchema = z.object({
  id: z.string(),
  name: z.string(),
  cron: z.string(),
  enabled: z.boolean(),
  prompt: z.string(),
  thread_title_template: z.string().nullable(),
  allowed_tools: z.string().nullable(),
  next_run_at: z.string().nullable(),
  last_run_at: z.string().nullable(),
  created_at: z.string(),
});

// ============================================================================
// State Schema (used by both hub and clients)
// ============================================================================

export const stateSchema = createStateSchema({
  threads: {
    schema: threadSchema,
    type: 'thread',
    primaryKey: 'id',
  },
  messages: {
    schema: messageSchema,
    type: 'message',
    primaryKey: 'id',
  },
  toolCalls: {
    schema: toolCallSchema,
    type: 'tool_call',
    primaryKey: 'id',
  },
  approvals: {
    schema: approvalSchema,
    type: 'approval',
    primaryKey: 'id',
  },
  workers: {
    schema: workerSchema,
    type: 'worker',
    primaryKey: 'id',
  },
  schedules: {
    schema: scheduleSchema,
    type: 'schedule',
    primaryKey: 'id',
  },
});

// Type exports
export type Thread = z.infer<typeof threadSchema>;
export type Message = z.infer<typeof messageSchema>;
export type ToolCall = z.infer<typeof toolCallSchema>;
export type Approval = z.infer<typeof approvalSchema>;
export type Worker = z.infer<typeof workerSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
```

---

### Phase 4: Hub Outbox Publisher

**Goal**: Publish state changes from the outbox to the Durable Streams server.

#### 4.1 Outbox Publisher Service

**New file: `packages/hub/src/streams/publisher.ts`**

```typescript
import { DurableStream } from '@durable-streams/client';
import { eq, isNull, asc } from 'drizzle-orm';
import { outbox } from '../db/schema';
import type { HubDatabase } from '../db';

export class OutboxPublisher {
  private db: HubDatabase;
  private streamUrl: string;
  private stream: DurableStream | null = null;
  private running = false;
  private pollInterval: number;
  
  constructor(db: HubDatabase, streamUrl: string, pollIntervalMs = 100) {
    this.db = db;
    this.streamUrl = streamUrl;
    this.pollInterval = pollIntervalMs;
  }
  
  async start() {
    // Create or open the stream
    this.stream = new DurableStream({
      url: this.streamUrl,
      contentType: 'application/json',
    });
    
    // Ensure stream exists
    await DurableStream.create({
      url: this.streamUrl,
      contentType: 'application/json',
    });
    
    this.running = true;
    this.poll();
  }
  
  stop() {
    this.running = false;
  }
  
  private async poll() {
    while (this.running) {
      try {
        await this.publishBatch();
      } catch (error) {
        console.error('[publisher] Error publishing batch:', error);
      }
      await new Promise(resolve => setTimeout(resolve, this.pollInterval));
    }
  }
  
  private async publishBatch() {
    if (!this.stream) return;
    
    // Get unpublished outbox rows (batch of 100)
    const unpublished = this.db
      .select()
      .from(outbox)
      .where(isNull(outbox.published_at))
      .orderBy(asc(outbox.id))
      .limit(100)
      .all();
    
    if (unpublished.length === 0) return;
    
    const now = new Date().toISOString();
    
    // Append each event to the stream
    for (const row of unpublished) {
      await this.stream.append(JSON.parse(row.event_json));
      
      // Mark as published
      this.db
        .update(outbox)
        .set({ published_at: now })
        .where(eq(outbox.id, row.id))
        .run();
    }
    
    console.log(`[publisher] Published ${unpublished.length} events`);
  }
}
```

#### 4.2 Update Query Functions to Use Outbox

**Example - `packages/hub/src/db/queries/threads.ts`**:

```typescript
import { eq } from 'drizzle-orm';
import { threads, outbox } from '../schema';
import { stateSchema } from '@remy/core/state/schema';
import type { HubDatabase } from '../index';
import { generateId } from '@remy/core/utils/id';

export interface CreateThreadInput {
  sourceType: string;
  sourceId?: string;
  title?: string;
}

export function createThread(
  db: HubDatabase,
  input: CreateThreadInput,
  txid?: string
) {
  const now = new Date().toISOString();
  const id = generateId('th');
  
  const thread = {
    id,
    title: input.title ?? null,
    status: 'active',
    source_type: input.sourceType,
    source_id: input.sourceId ?? null,
    created_at: now,
    updated_at: now,
  };
  
  // Transaction: insert thread + outbox event
  return db.transaction((tx) => {
    tx.insert(threads).values(thread).run();
    
    // Create State Protocol event using the schema helpers
    const event = stateSchema.threads.insert({
      value: thread,
      headers: { txid },
    });
    
    // Insert outbox event
    tx.insert(outbox).values({
      stream_name: 'state:default',
      event_json: JSON.stringify(event),
      txid,
    }).run();
    
    return thread;
  });
}

export function updateThread(
  db: HubDatabase,
  id: string,
  updates: Partial<{ title: string; status: string }>,
  txid?: string
) {
  const now = new Date().toISOString();
  
  return db.transaction((tx) => {
    // Get current thread
    const current = tx.select().from(threads).where(eq(threads.id, id)).get();
    if (!current) throw new Error(`Thread not found: ${id}`);
    
    // Update thread
    const updated = { ...current, ...updates, updated_at: now };
    tx.update(threads).set(updated).where(eq(threads.id, id)).run();
    
    // Create State Protocol event
    const event = stateSchema.threads.update({
      value: updated,
      oldValue: current,
      headers: { txid },
    });
    
    // Insert outbox event
    tx.insert(outbox).values({
      stream_name: 'state:default',
      event_json: JSON.stringify(event),
      txid,
    }).run();
    
    return updated;
  });
}
```

---

### Phase 5: Client Migration with createStreamDB

**Goal**: Replace LiveStore with `@durable-streams/state` and `createStreamDB()`.

#### 5.1 Install Dependencies

```bash
# In packages/web
bun add @durable-streams/client @durable-streams/state @tanstack/react-db zod

# In packages/client (TUI)
bun add @durable-streams/client @durable-streams/state @tanstack/db zod
```

#### 5.2 Create Web Client Store

**New file: `packages/web/src/store/index.tsx`**

```typescript
import { createStreamDB } from '@durable-streams/state';
import { DurableStream } from '@durable-streams/client';
import { useLiveQuery } from '@tanstack/react-db';
import { eq } from '@tanstack/db';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { stateSchema } from '@remy/core/state/schema';

// ============================================================================
// StreamDB Instance
// ============================================================================

export type AppDB = Awaited<ReturnType<typeof createAppDB>>;

async function createAppDB(streamUrl: string) {
  // Ensure stream exists before connecting
  try {
    const stream = new DurableStream({ url: streamUrl, contentType: 'application/json' });
    const head = await stream.head();
    if (!head) {
      await DurableStream.create({ url: streamUrl, contentType: 'application/json' });
    }
  } catch {
    await DurableStream.create({ url: streamUrl, contentType: 'application/json' });
  }
  
  const db = createStreamDB({
    streamOptions: {
      url: streamUrl,
      contentType: 'application/json',
    },
    state: stateSchema,
  });
  
  // Preload initial data
  await db.preload();
  
  return db;
}

// ============================================================================
// React Context
// ============================================================================

const DBContext = createContext<AppDB | null>(null);

export function useDB() {
  const db = useContext(DBContext);
  if (!db) throw new Error('useDB must be used within StoreProvider');
  return db;
}

export function StoreProvider({ 
  children, 
  streamUrl = 'http://localhost:4437/v1/stream/state:default' 
}: { 
  children: ReactNode;
  streamUrl?: string;
}) {
  const [db, setDB] = useState<AppDB | null>(null);
  const [error, setError] = useState<Error | null>(null);
  
  useEffect(() => {
    createAppDB(streamUrl)
      .then(setDB)
      .catch(setError);
    
    return () => {
      db?.close();
    };
  }, [streamUrl]);
  
  if (error) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center text-destructive">
          <div className="text-lg font-medium">Connection Error</div>
          <div className="text-sm">{error.message}</div>
        </div>
      </div>
    );
  }
  
  if (!db) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-lg font-medium">Connecting...</div>
      </div>
    );
  }
  
  return (
    <DBContext.Provider value={db}>
      {children}
    </DBContext.Provider>
  );
}

// ============================================================================
// Reactive Query Hooks (using TanStack DB's useLiveQuery)
// ============================================================================

/**
 * Get all threads, sorted by updated_at descending
 */
export function useThreads() {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ threads: db.collections.threads })
      .orderBy(({ threads }) => threads.updated_at, 'desc')
  );
  return data ?? [];
}

/**
 * Get a single thread by ID
 */
export function useThread(threadId: string) {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ threads: db.collections.threads })
      .where(({ threads }) => eq(threads.id, threadId))
  );
  return data?.[0] ?? null;
}

/**
 * Get messages for a thread, sorted by created_at ascending
 */
export function useMessages(threadId: string) {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ messages: db.collections.messages })
      .where(({ messages }) => eq(messages.thread_id, threadId))
      .orderBy(({ messages }) => messages.created_at, 'asc')
  );
  return data ?? [];
}

/**
 * Get pending approvals
 */
export function usePendingApprovals() {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ approvals: db.collections.approvals })
      .where(({ approvals }) => eq(approvals.status, 'pending'))
  );
  return data ?? [];
}

/**
 * Get online workers
 */
export function useOnlineWorkers() {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ workers: db.collections.workers })
      .where(({ workers }) => eq(workers.status, 'online'))
  );
  return data ?? [];
}

/**
 * Get all workers
 */
export function useWorkers() {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q.from({ workers: db.collections.workers })
  );
  return data ?? [];
}

/**
 * Get tool calls for a thread
 */
export function useToolCalls(threadId: string) {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q
      .from({ toolCalls: db.collections.toolCalls })
      .where(({ toolCalls }) => eq(toolCalls.thread_id, threadId))
      .orderBy(({ toolCalls }) => toolCalls.created_at, 'asc')
  );
  return data ?? [];
}

/**
 * Get all schedules
 */
export function useSchedules() {
  const db = useDB();
  const { data } = useLiveQuery((q) =>
    q.from({ schedules: db.collections.schedules })
  );
  return data ?? [];
}
```

#### 5.3 Create TUI Client Store

The TUI client uses the same `createStreamDB` but without React hooks:

**New file: `packages/client/src/store/index.ts`**

```typescript
import { createStreamDB } from '@durable-streams/state';
import { DurableStream } from '@durable-streams/client';
import { stateSchema } from '@remy/core/state/schema';

export type AppDB = Awaited<ReturnType<typeof createAppDB>>;

let dbInstance: AppDB | null = null;

export async function initializeStore(streamUrl: string): Promise<AppDB> {
  // Ensure stream exists
  try {
    const stream = new DurableStream({ url: streamUrl, contentType: 'application/json' });
    const head = await stream.head();
    if (!head) {
      await DurableStream.create({ url: streamUrl, contentType: 'application/json' });
    }
  } catch {
    await DurableStream.create({ url: streamUrl, contentType: 'application/json' });
  }
  
  const db = createStreamDB({
    streamOptions: {
      url: streamUrl,
      contentType: 'application/json',
    },
    state: stateSchema,
  });
  
  await db.preload();
  dbInstance = db;
  
  return db;
}

export function getDB(): AppDB {
  if (!dbInstance) throw new Error('Store not initialized');
  return dbInstance;
}

export function closeStore() {
  dbInstance?.close();
  dbInstance = null;
}

// Re-export schema for convenience
export { stateSchema };
```

For TUI, use `collection.subscribeChanges()` for reactivity:

```typescript
// In TUI components, subscribe to collection changes
const db = getDB();

db.collections.threads.subscribeChanges((changes) => {
  // Re-render UI when threads change
  for (const change of changes) {
    console.log(`Thread ${change.type}:`, change.value);
  }
});
```

---

### Phase 6: Remove Legacy Code

**Goal**: Clean removal of all LiveStore dependencies.

#### 6.1 Files to Delete

```
packages/hub/src/db/schema.ts          # OLD LiveStore schema (replaced)
packages/hub/src/db/client.ts          # LiveStore client
packages/hub/src/sync-server.ts        # LiveStore sync
packages/hub/src/sync-client.ts        # LiveStore sync client

packages/web/src/store/livestore.worker.ts
packages/web/src/store/schema.ts       # OLD LiveStore schema re-export

packages/client/src/store/livestore.ts
```

#### 6.2 Dependencies to Remove

**packages/hub/package.json**:
```diff
- "@livestore/livestore": "...",
- "effect": "...",
+ "drizzle-orm": "...",
+ "better-sqlite3": "...",
+ "@durable-streams/client": "...",
+ "@durable-streams/server": "...",
```

**packages/web/package.json**:
```diff
- "@livestore/adapter-web": "...",
- "@livestore/react": "...",
- "effect": "...",
+ "@durable-streams/client": "...",
+ "@durable-streams/state": "...",
+ "@tanstack/react-db": "...",
+ "@tanstack/db": "...",
```

**packages/client/package.json**:
```diff
- "@livestore/adapter-node": "...",
- "effect": "...",
+ "@durable-streams/client": "...",
+ "@durable-streams/state": "...",
+ "@tanstack/db": "...",
```

---

## Migration Checklist

### Phase 1: Durable Streams Server
- [ ] Download/install Durable Streams server binary or Node.js package
- [ ] Create `packages/hub/src/streams/server.ts`
- [ ] Add stream server startup to hub initialization
- [ ] Test stream creation and append

### Phase 2: Hub Database (Drizzle)
- [ ] Install Drizzle dependencies
- [ ] Create `packages/hub/src/db/schema.ts` with all tables + outbox
- [ ] Create database client (`packages/hub/src/db/index.ts`)
- [ ] Run Drizzle migrations

### Phase 3: State Schema
- [ ] Install `@durable-streams/state` and `zod` in `packages/core`
- [ ] Create `packages/core/src/state/schema.ts`
- [ ] Export schema from `@remy/core`

### Phase 4: Hub Outbox Publisher
- [ ] Create `packages/hub/src/streams/publisher.ts`
- [ ] Update all query functions to use outbox pattern
- [ ] Start publisher in server initialization
- [ ] Test event publication

### Phase 5: Web Client
- [ ] Install `@durable-streams/state`, `@tanstack/react-db`
- [ ] Create `packages/web/src/store/index.tsx` with `createStreamDB`
- [ ] Update all components to use new hooks (`useLiveQuery`)
- [ ] Remove LiveStore imports

### Phase 6: TUI Client
- [ ] Install `@durable-streams/state`, `@tanstack/db`
- [ ] Create `packages/client/src/store/index.ts`
- [ ] Update TUI components to use new store
- [ ] Use `subscribeChanges()` for reactivity

### Phase 7: Cleanup
- [ ] Delete all LiveStore files
- [ ] Remove LiveStore dependencies from all package.json
- [ ] Update all imports
- [ ] Run tests
- [ ] Manual testing

---

## Key Benefits of This Approach

### 1. Official Protocol Implementation
Using `@durable-streams/client` and `@durable-streams/state` means we get:
- Battle-tested protocol implementation
- Automatic reconnection and resume
- Proper offset tracking
- Conformance test coverage

### 2. TanStack DB Integration Out of the Box
`createStreamDB()` creates proper TanStack DB collections:
- Sub-millisecond reactive queries via differential dataflow
- `useLiveQuery()` for React components
- Joins, filtering, sorting, aggregation
- Optimistic updates with rollback

### 3. Standard Schema Validation
Using Zod schemas that are Standard Schema compatible:
- Runtime validation at boundaries
- TypeScript type inference
- Reusable across hub and clients

### 4. Clean Separation of Concerns
- **Hub**: Drizzle for business logic, outbox for reliable publish
- **Stream Server**: Durable Streams protocol (can be external service)
- **Clients**: `createStreamDB()` handles all sync complexity

---

## Open Questions

1. **Stream Server Deployment**: Should we use the Caddy binary, Node.js server, or hosted service?

2. **Stream Partitioning**: Currently using single `state:default` stream. Need multi-workspace?

3. **Token Streaming**: LLM token streaming could use separate streams (`run:{id}:tokens`) or the existing SSE approach.

4. **Worker Communication**: Workers still use SSE for commands. Keep this or migrate?

---

## Quick Start Commands

After migration:

```bash
# Terminal 1: Start Durable Streams server
./durable-streams-server dev  # Or: bun run dev in packages/hub

# Terminal 2: Start hub
cd packages/hub && bun run dev

# Terminal 3: Start web client
cd packages/web && bun run dev

# Terminal 4: Start TUI
cd packages/client && bun run dev
```

Verify sync:
1. Send message in web client
2. Confirm it appears in TUI
3. Check hub logs for outbox publication
4. Check browser Network tab for stream SSE connection
