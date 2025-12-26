# LiveStore Sync Simplification Migration Plan

## Overview

This document outlines the migration from Durable Streams-based sync to a simplified Hub-native sync architecture. The goal is to eliminate the Durable Streams dependency while maintaining full LiveStore sync functionality.

## Current Architecture (To Be Removed)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              HUB                                            │
│                                                                             │
│  LiveStore (SQLite) ──► DS-Native Backend ──► Durable Streams               │
│                                                     │                       │
│  Sync Proxy (/sync/*) ◄───────────────────────────┘                        │
│        │                                                                    │
└────────┼────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Dev Durable Streams Server (port 4437)                                     │
│  In-memory event storage for development                                    │
└─────────────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Clients (Web, TUI)                                                         │
│  DurableSyncBackend → Hub /sync/* proxy → Durable Streams                   │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Problems with current architecture:**
1. Extra service to run (Durable Streams dev server)
2. Events flow through multiple hops: Hub → DS → Proxy → Client
3. Complex codebase with separate sync package
4. Hub pushes events to DS, then clients pull from DS via proxy

## New Architecture (Target)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              HUB                                            │
│                                                                             │
│  LiveStore (SQLite)                                                         │
│  ├─ Event Log (source of truth)                                             │
│  └─ Materialized Tables                                                     │
│        │                                                                    │
│        │ Query events directly                                              │
│        ▼                                                                    │
│  Hub Sync Server (new)                                                      │
│  ├─ POST /sync/pull   - Batch pull events since cursor                      │
│  ├─ POST /sync/push   - Receive client events (optional)                    │
│  ├─ GET  /sync/ping   - Health check                                        │
│  └─ WS   /sync/ws     - Real-time event streaming (optional)                │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
         │
         │ HTTP/WebSocket (direct)
         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  Clients (Web, TUI)                                                         │
│  HubSyncBackend (new) → Hub /sync/* directly                                │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Benefits:**
1. No external service required
2. Direct sync path: Hub ↔ Client
3. Simpler codebase (delete entire package)
4. Lower latency
5. Hub's SQLite IS the source of truth

---

## Files to Delete (Complete Removal)

### 1. `packages/livestore-sync-durable/` (entire package)

Delete the entire directory containing:

```
packages/livestore-sync-durable/
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts
│   ├── codec.ts
│   ├── protocol.ts
│   ├── types.ts
│   ├── durable-streams.d.ts
│   ├── client/
│   │   ├── index.ts
│   │   ├── backend.ts           # DurableSyncBackend
│   │   ├── ds-native-backend.ts # DS-Native backend for hub
│   │   └── connection.ts
│   ├── server/
│   │   ├── index.ts
│   │   ├── server.ts            # Sync proxy server
│   │   ├── store.ts             # Durable Streams store wrapper
│   │   └── sequencer.ts
│   └── shared/
│       └── index.ts
```

### 2. `packages/hub/src/durable-streams-dev.ts`

Delete the embedded Durable Streams development server (~415 lines).

### 3. `packages/hub/src/sync.ts`

Delete the hub sync configuration file that creates DS backends and sync proxy.

---

## Files to Modify

### 1. `packages/hub/package.json`

**Remove dependency:**
```diff
  "dependencies": {
-   "@remy/livestore-sync-durable": "workspace:*",
    ...
  }
```

### 2. `packages/hub/src/index.ts`

**Remove exports:**
```diff
- export { createHubSync, type HubSyncConfig } from './sync.ts'
- export { createDevDurableStreamsServer, type DevDurableStreamsServer } from './durable-streams-dev.ts'
```

### 3. `packages/hub/src/server.ts`

**Remove sync proxy mounting and DS-related imports:**
```diff
- import { createHubSync, type HubSyncConfig } from './sync'

  export interface ServerOptions {
    store: Store
    port?: number
    hostname?: string
    verbose?: boolean
    modelConfig?: ModelConfig
-   sync?: HubSyncConfig
  }

  // In createServer():
- const syncProxy = sync ? createHubSync(sync) : undefined
- if (syncProxy) {
-   log('Mounting sync proxy at /sync/*')
-   app.route('/sync', syncProxy.proxyApp)
- }
```

**Add new Hub Sync Server (see New Code section below).**

### 4. `packages/hub/src/db/client.ts`

**Simplify createStore to remove sync options:**
```diff
- import type { SyncOptions } from '@livestore/common'

- export async function createStore(dataDir?: string, syncOptions?: SyncOptions): Promise<Store> {
+ export async function createStore(dataDir?: string): Promise<Store> {
    const adapter = makeAdapter({
      storage: dataDir ? { type: 'fs', baseDirectory: dataDir } : { type: 'in-memory' },
-     sync: syncOptions,
    })
    // ...
  }

- export async function getStore(dataDir?: string, syncOptions?: SyncOptions): Promise<Store> {
+ export async function getStore(dataDir?: string): Promise<Store> {
```

### 5. `packages/cli/src/commands/dev.ts`

**Remove Durable Streams server startup:**
```diff
- import {
-   createDevDurableStreamsServer,
-   type DevDurableStreamsServer,
- } from "@remy/hub/durable-streams-dev";

  interface DevOptions {
    port?: string;
    hubUrl?: string;
    verbose?: boolean;
    dataDir?: string;
    inMemory?: boolean;
-   dsPort?: string;
-   noSync?: boolean;
  }

  async function startDev(options: DevOptions): Promise<void> {
-   const dsPort = options.dsPort ? parseInt(options.dsPort, 10) : 4437;
-   const skipSync = options.noSync ?? false;

-   let dsServer: DevDurableStreamsServer | null = null;

    // Remove all dsServer startup, shutdown, and logging code

-   // 1. Start Durable Streams server
-   if (!skipSync) {
-     console.log("📦 Starting Durable Streams server...");
-     dsServer = await createDevDurableStreamsServer({ port: dsPort });
-     console.log(`✅ Durable Streams running on ${dsServer.url}\n`);
-     process.env.REMY_SYNC_ENABLED = "1";
-   }

-   const { createHubSync } = await import("@remy/hub/sync");
-   const syncOptions = dsServer
-     ? createHubSync({ ... }).syncOptions
-     : undefined;

-   const store = await createStore(dataDir, syncOptions);
+   const store = await createStore(dataDir);

    hubServer = await createServer({
      store,
      port,
      hostname: "localhost",
      verbose,
-     sync: dsServer ? { ... } : undefined,
    });
  }

  export const devCommand = new Command("dev")
    .description("Start all Remy services in development mode (hub, worker)")
-   .option("--ds-port <port>", "Durable Streams server port", "4437")
-   .option("--no-sync", "Disable sync (skip Durable Streams)")
```

### 6. `packages/web/package.json`

**Remove dependency:**
```diff
  "dependencies": {
-   "@remy/livestore-sync-durable": "workspace:*",
    ...
  }
```

### 7. `packages/web/src/store/livestore.worker.ts`

**Replace DurableSyncBackend with HubSyncBackend:**
```diff
- import { createDurableSyncBackend } from "@remy/livestore-sync-durable/client";
+ import { createHubSyncBackend } from "@remy/hub/sync-client";

  const HUB_SYNC_URL = ...;

- const syncConfig: any = {
-   backend: (_args: unknown) =>
-     Effect.sync(() =>
-       createDurableSyncBackend({
-         baseUrl: `${HUB_SYNC_URL}/sync`,
-         logId: "remy-hub",
-       })
-     ),
-   initialSyncOptions: { _tag: "Blocking", timeout: 30_000 },
- };

+ const syncConfig = {
+   backend: (_args: unknown) =>
+     Effect.sync(() =>
+       createHubSyncBackend({
+         hubUrl: HUB_SYNC_URL,
+       })
+     ),
+   initialSyncOptions: { _tag: "Blocking", timeout: 30_000 },
+ };

  makeWorker({
    schema,
    sync: syncConfig,
  });
```

### 8. `packages/client/package.json`

**Remove dependency:**
```diff
  "dependencies": {
-   "@remy/livestore-sync-durable": "workspace:*",
    ...
  }
```

### 9. `packages/client/src/store/livestore.ts`

**Replace DurableSyncBackend with HubSyncBackend:**
```diff
- import { createDurableSyncBackend } from "@remy/livestore-sync-durable/client";
+ import { createHubSyncBackend } from "@remy/hub/sync-client";

  export function createLiveStoreAdapter() {
    const hubUrl = getHubUrl();

-   console.log(`[LiveStore] Sync enabled, connecting to ${hubUrl}/sync`);
+   console.log(`[LiveStore] Sync enabled, connecting to ${hubUrl}`);

    return makeAdapter({
      storage: { type: "fs", baseDirectory: dataDir },
      sync: {
        backend: (args) =>
          Effect.sync(() =>
-           createDurableSyncBackend({
-             baseUrl: `${hubUrl}/sync`,
-             logId: "remy-hub",
-           }),
+           createHubSyncBackend({
+             hubUrl,
+           }),
          ),
        initialSync: { _tag: "Blocking", timeout: 30_000 },
      },
    });
  }
```

### 10. Root `package.json` (workspace)

**Remove workspace entry:**
```diff
  "workspaces": [
    "packages/core",
    "packages/hub",
    "packages/worker",
    "packages/cli",
    "packages/web",
    "packages/client",
-   "packages/livestore-sync-durable",
    "packages/tools/*"
  ]
```

### 11. Root `tsconfig.json`

**Remove path mapping:**
```diff
  "paths": {
-   "@remy/livestore-sync-durable/*": ["./packages/livestore-sync-durable/src/*"],
    ...
  }
```

---

## New Code to Write

### 1. `packages/hub/src/sync-server.ts` (NEW)

Hub Sync Server - serves events directly from LiveStore's SQLite event log.

```typescript
/**
 * Hub Sync Server - serves LiveStore events directly from Hub's SQLite
 *
 * Implements the sync protocol that clients expect:
 * - POST /sync/pull - Batch pull events since cursor
 * - POST /sync/push - Receive client events (for bidirectional sync)
 * - GET  /sync/ping - Health check
 *
 * This replaces the Durable Streams sync proxy with direct event serving.
 */

import { Hono } from 'hono'
import type { Store } from './db/client'

export interface HubSyncServerConfig {
  store: Store
}

/**
 * Create sync server routes for Hub
 *
 * These routes serve LiveStore events directly from Hub's SQLite database,
 * allowing clients to sync without an external Durable Streams service.
 */
export function createHubSyncServer(config: HubSyncServerConfig) {
  const { store } = config
  const app = new Hono()

  // Health check
  app.get('/ping', (c) => {
    return c.json({
      ok: true,
      timestamp: Date.now(),
    })
  })

  // Pull events since cursor
  app.post('/pull', async (c) => {
    const body = await c.req.json()
    const { fromSeqNum, limit = 100 } = body

    // Query events from LiveStore's event log
    // LiveStore stores events internally - we need to access them
    // through the store's internal APIs or by querying the eventlog DB
    const events = await getEventsSince(store, fromSeqNum, limit)

    const lastEvent = events[events.length - 1]
    const hasMore = events.length === limit

    return c.json({
      events: events.map(formatEventForSync),
      metadata: {
        cursor: lastEvent?.seqNum ?? fromSeqNum,
      },
      hasMore,
    })
  })

  // Push events from client (for bidirectional sync)
  app.post('/push', async (c) => {
    const body = await c.req.json()
    const { events } = body

    // For hub-spoke architecture, clients are typically read-only
    // But we can support client pushes if needed
    // This would commit events to the store

    return c.json({
      success: true,
      count: events?.length ?? 0,
    })
  })

  return app
}

/**
 * Query events from LiveStore's event log since a sequence number
 *
 * LiveStore stores events in an internal SQLite table. We need to:
 * 1. Access the eventlog database
 * 2. Query events with seqNum > fromSeqNum
 * 3. Return them in the format clients expect
 */
async function getEventsSince(
  store: Store,
  fromSeqNum: number | undefined,
  limit: number
): Promise<Array<LiveStoreEventEncoded>> {
  // TODO: Implement event log query
  // This requires understanding LiveStore's internal event storage
  //
  // Options:
  // 1. Use store._dev APIs if available
  // 2. Query the eventlog SQLite database directly
  // 3. Use the LeaderSyncProcessor.pull API
  //
  // The implementation depends on what LiveStore exposes

  return []
}

/**
 * Format a LiveStore event for the sync protocol
 */
function formatEventForSync(event: LiveStoreEventEncoded) {
  return {
    event: {
      name: event.name,
      args: event.args,
      seqNum: event.seqNum.global,
      parentSeqNum: event.parentSeqNum.global,
      clientId: event.clientId,
      sessionId: event.sessionId,
    },
    metadata: {
      cursor: String(event.seqNum.global),
    },
  }
}

type LiveStoreEventEncoded = {
  name: string
  args: unknown
  seqNum: { global: number; client: number }
  parentSeqNum: { global: number; client: number }
  clientId: string
  sessionId: string
}
```

### 2. `packages/hub/src/sync-client.ts` (NEW)

Hub Sync Backend for clients - implements LiveStore's SyncBackend interface.

```typescript
/**
 * Hub Sync Backend - LiveStore SyncBackend that syncs directly with Hub
 *
 * This replaces DurableSyncBackend, connecting clients directly to Hub
 * instead of going through Durable Streams.
 */

import { Effect, Option, Stream, SubscriptionRef } from "effect"

export interface HubSyncBackendConfig {
  /** Hub server URL (e.g., "http://localhost:3100") */
  hubUrl: string
  /** Request timeout in ms (default: 30000) */
  timeout?: number
  /** Polling interval in ms for continuous sync (default: 2000) */
  pollInterval?: number
}

/**
 * Create a sync backend that connects directly to Hub
 *
 * Implements LiveStore's SyncBackend interface:
 * - connect: Verify connection to hub
 * - pull: Stream events from hub since cursor
 * - push: Send events to hub
 * - isConnected: Connection status
 * - metadata: Backend info
 */
export function createHubSyncBackend(config: HubSyncBackendConfig) {
  const { hubUrl, timeout = 30_000, pollInterval = 2000 } = config
  const syncUrl = `${hubUrl}/sync`

  // Connection status ref
  const isConnectedRef = Effect.runSync(SubscriptionRef.make(false))

  /**
   * Fetch JSON from hub sync endpoint
   */
  const fetchJSON = async (
    endpoint: string,
    method: "GET" | "POST",
    body?: unknown
  ): Promise<unknown> => {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)

    try {
      const response = await fetch(`${syncUrl}${endpoint}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`HTTP ${response.status}: ${text}`)
      }

      return response.json()
    } finally {
      clearTimeout(timeoutId)
    }
  }

  /**
   * Connect to hub sync endpoint
   */
  const connect = Effect.gen(function* () {
    try {
      console.log(`[hub-sync] Connecting to ${syncUrl}`)
      const response = (await fetchJSON("/ping", "GET")) as { ok: boolean }
      if (response.ok) {
        console.log(`[hub-sync] Connected successfully`)
        yield* SubscriptionRef.set(isConnectedRef, true)
      }
    } catch (error) {
      console.error(`[hub-sync] Connection failed:`, error)
      // Ignore - LiveStore will retry
    }
  })

  /**
   * Pull events from hub
   *
   * Returns a Stream that emits batches of events.
   * LiveStore expects: { batch: Array<{ eventEncoded, metadata }>, remaining: number }
   */
  const pull = (
    cursorOpt: Option.Option<{
      cursor: unknown
      metadata: Option.Option<{ seqNum?: number }>
    }>
  ) => {
    // Extract sequence number from cursor
    let fromSeqNum: number | undefined
    if (Option.isSome(cursorOpt)) {
      const cursorVal = cursorOpt.value
      if (Option.isSome(cursorVal.metadata)) {
        fromSeqNum = cursorVal.metadata.value?.seqNum
      }
    }

    return Stream.fromEffect(
      Effect.gen(function* () {
        console.log(
          `[hub-sync] Pulling from ${syncUrl} (seqNum: ${fromSeqNum ?? "beginning"})`
        )

        const response = (await fetchJSON("/pull", "POST", {
          fromSeqNum,
          limit: 100,
        })) as {
          events: Array<{
            event: {
              name: string
              args: unknown
              seqNum: number
              parentSeqNum: number
              clientId: string
              sessionId: string
            }
            metadata: { cursor: string }
          }>
          hasMore: boolean
          metadata: { cursor: number }
        }

        const eventCount = response.events?.length ?? 0
        console.log(
          `[hub-sync] Pulled ${eventCount} events, hasMore: ${response.hasMore}`
        )

        // Convert to LiveStore's expected format
        const batch = response.events.map((syncEvent) => ({
          eventEncoded: {
            name: syncEvent.event.name,
            args: syncEvent.event.args,
            seqNum: syncEvent.event.seqNum,
            parentSeqNum: syncEvent.event.parentSeqNum ?? 0,
            clientId: syncEvent.event.clientId,
            sessionId: syncEvent.event.sessionId,
          },
          metadata: Option.some({
            seqNum: syncEvent.event.seqNum,
          }),
        }))

        // Keep sync loop alive
        const shouldContinue = eventCount > 0 || response.hasMore
        if (!shouldContinue) {
          yield* Effect.sleep(`${pollInterval} millis`)
        }

        return {
          batch,
          remaining: 1, // Always return 1 to keep realtime sync alive
        }
      })
    )
  }

  /**
   * Push events to hub
   *
   * For hub-spoke architecture, clients are typically read-only.
   * This is a no-op unless bidirectional sync is needed.
   */
  const push = (batch: ReadonlyArray<unknown>) => {
    return Effect.gen(function* () {
      if (batch.length === 0) return

      console.log(`[hub-sync] Pushing ${batch.length} events to ${syncUrl}`)

      const response = (await fetchJSON("/push", "POST", {
        events: batch,
      })) as { success: boolean }

      if (!response.success) {
        yield* Effect.fail(new Error("Push rejected by hub"))
      }
    })
  }

  return {
    connect,
    pull,
    push,
    isConnected: isConnectedRef,
    metadata: {
      name: "HubSyncBackend",
      description: "Direct sync with Remy Hub",
      hubUrl,
    },
  }
}
```

### 3. Update `packages/hub/src/index.ts` exports

```typescript
// Add new exports
export { createHubSyncServer } from './sync-server'
export { createHubSyncBackend } from './sync-client'
```

### 4. Update `packages/hub/src/server.ts` to mount sync server

```typescript
import { createHubSyncServer } from './sync-server'

// In createServer():
const syncServer = createHubSyncServer({ store })
app.route('/sync', syncServer)

console.log('Sync server mounted at /sync/*')
```

---

## Implementation Notes

### Accessing LiveStore's Event Log

The main challenge is accessing LiveStore's internal event log. Options:

1. **Use `store._dev` APIs** - LiveStore may expose development APIs for accessing events
2. **Query eventlog SQLite directly** - LiveStore stores events in a SQLite database
3. **Use LeaderSyncProcessor** - The leader thread has APIs for pulling events

Need to investigate which approach works best. Check:
- `@livestore/common/dist/leader-thread/eventlog.d.ts` - Has `getEventsSince`
- `@livestore/common/dist/adapter-types.d.ts` - Has `ClientSessionLeaderThreadProxy.events.pull`

### Event Format

LiveStore events have this structure:
```typescript
{
  name: string           // e.g., "v1.MessageCreated"
  args: unknown          // Event payload
  seqNum: {
    global: number       // Global sequence number
    client: number       // Client-local sequence number
  }
  parentSeqNum: {
    global: number
    client: number
  }
  clientId: string
  sessionId: string
}
```

The sync protocol should use `seqNum.global` as the cursor.

### Polling vs WebSocket

Initial implementation uses HTTP polling (every 2s by default).

Future enhancement: Add WebSocket support (`/sync/ws`) for real-time push notifications when hub commits new events. This would reduce latency from 2s to near-instant.

---

## Migration Steps

### Phase 1: Preparation

1. [ ] Create feature branch: `git checkout -b simplify-livestore-sync`
2. [ ] Ensure all tests pass before changes
3. [ ] Document current sync behavior for reference

### Phase 2: Add New Sync Infrastructure

4. [ ] Create `packages/hub/src/sync-server.ts`
5. [ ] Create `packages/hub/src/sync-client.ts`
6. [ ] Update `packages/hub/src/index.ts` with new exports
7. [ ] Mount sync server in `packages/hub/src/server.ts`
8. [ ] Test hub sync server endpoints manually

### Phase 3: Migrate Clients

9. [ ] Update `packages/web/src/store/livestore.worker.ts` to use `HubSyncBackend`
10. [ ] Update `packages/client/src/store/livestore.ts` to use `HubSyncBackend`
11. [ ] Update client `package.json` files to remove old dependency
12. [ ] Test client sync with new backend

### Phase 4: Remove Legacy Code

13. [ ] Delete `packages/livestore-sync-durable/` directory
14. [ ] Delete `packages/hub/src/durable-streams-dev.ts`
15. [ ] Delete `packages/hub/src/sync.ts`
16. [ ] Remove dependency from `packages/hub/package.json`
17. [ ] Update root `package.json` workspaces
18. [ ] Update root `tsconfig.json` paths

### Phase 5: Update CLI

19. [ ] Update `packages/cli/src/commands/dev.ts`:
    - Remove DS server startup
    - Remove `--ds-port` and `--no-sync` options
    - Simplify store creation
20. [ ] Update help text and documentation

### Phase 6: Cleanup

21. [ ] Run `bun install` to update lockfile
22. [ ] Run linter and fix any issues
23. [ ] Run all tests
24. [ ] Update documentation files:
    - `docs/design.md`
    - `docs/web-client-design.md`
    - Any other docs referencing Durable Streams

### Phase 7: Final Verification

25. [ ] Start dev environment: `bun dev`
26. [ ] Verify hub starts without DS
27. [ ] Verify web client syncs correctly
28. [ ] Verify TUI client syncs correctly
29. [ ] Test creating threads and messages
30. [ ] Test tool calls and approvals
31. [ ] Test multiple clients syncing simultaneously

---

## Rollback Plan

If issues arise during migration:

1. Keep the feature branch separate until fully tested
2. The old code can be restored from git history
3. Dependencies can be re-added to package.json files

---

## Future Enhancements

After the initial migration:

1. **WebSocket real-time sync** - Add `/sync/ws` endpoint for push-based sync
2. **Event log compaction** - Implement event log cleanup for large datasets
3. **Backup to S3** - Add periodic SQLite backup for disaster recovery
4. **Auth on sync endpoints** - Add authentication for production use

---

## Files Summary

### To Delete (7 files + directory)
- `packages/livestore-sync-durable/` (entire directory, ~14 files)
- `packages/hub/src/durable-streams-dev.ts`
- `packages/hub/src/sync.ts`

### To Modify (11 files)
- `packages/hub/package.json`
- `packages/hub/src/index.ts`
- `packages/hub/src/server.ts`
- `packages/hub/src/db/client.ts`
- `packages/cli/src/commands/dev.ts`
- `packages/web/package.json`
- `packages/web/src/store/livestore.worker.ts`
- `packages/client/package.json`
- `packages/client/src/store/livestore.ts`
- Root `package.json`
- Root `tsconfig.json`

### To Create (2 files)
- `packages/hub/src/sync-server.ts`
- `packages/hub/src/sync-client.ts`

---

## Dependencies Removed

- `@remy/livestore-sync-durable` (workspace package)
- `@durable-streams/client` (peer dependency, optional)

## Dependencies Unchanged

- `@livestore/adapter-node`
- `@livestore/adapter-web`
- `@livestore/livestore`
- `@livestore/common`
- `effect`
