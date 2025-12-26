/**
 * LiveStore Web Worker
 *
 * This worker handles the LiveStore database operations in a separate thread.
 * It must be imported with ?worker suffix in Vite.
 *
 * Sync is configured here to pull events directly from the Hub.
 */

import { makeWorker } from "@livestore/adapter-web/worker";
import { createHubSyncBackend } from "@remy/hub/sync-client";
import { Effect } from "effect";
import { schema } from "./schema";

// Hub URL - Hub runs on port 3100 by default (see packages/cli/src/commands/dev.ts)
// In Vite workers, import.meta.env is available for VITE_* prefixed vars
const HUB_URL =
  // biome-ignore lint/suspicious/noExplicitAny: Vite injects import.meta.env at build time
  (import.meta as any).env?.VITE_HUB_URL || "http://localhost:3100";

console.log("[livestore-worker] Hub URL:", HUB_URL);

// biome-ignore lint/suspicious/noExplicitAny: Type compatibility between our SyncBackend and LiveStore's internal types
const syncConfig: any = {
  backend: (_args: unknown) =>
    Effect.sync(() =>
      createHubSyncBackend({
        hubUrl: HUB_URL,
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
