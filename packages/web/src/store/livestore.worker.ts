/**
 * LiveStore Web Worker
 *
 * This worker handles the LiveStore database operations in a separate thread.
 * It must be imported with ?worker suffix in Vite.
 *
 * Sync is configured here to pull events from the hub via Durable Streams.
 */

import { makeWorker } from "@livestore/adapter-web/worker";
import { createDurableSyncBackend } from "@remy/livestore-sync-durable/client";
import { Effect } from "effect";
import { schema } from "./schema";

// Hub sync endpoint - matches the hub server's sync proxy mount point
// Hub runs on port 3100 by default (see packages/cli/src/commands/dev.ts)
const HUB_SYNC_URL =
  (globalThis as unknown as { VITE_HUB_URL?: string }).VITE_HUB_URL ||
  "http://localhost:3100";

// biome-ignore lint/suspicious/noExplicitAny: Type compatibility between our SyncBackend and LiveStore's internal types
const syncConfig: any = {
  backend: (_args: unknown) =>
    Effect.sync(() =>
      createDurableSyncBackend({
        baseUrl: `${HUB_SYNC_URL}/sync`,
        // Use same logId as hub to share data
        // Hub uses 'remy-hub' - see packages/hub/src/sync.ts
        logId: "remy-hub",
      }),
    ),
  // Full initial sync - fetch all existing data before accepting live updates
  // 30 second timeout should be plenty for initial sync
  initialSyncOptions: { _tag: "Blocking", timeout: 30_000 },
};

makeWorker({
  schema,
  sync: syncConfig,
});
