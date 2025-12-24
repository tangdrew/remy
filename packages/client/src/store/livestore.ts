/**
 * LiveStore adapter configuration
 *
 * Creates a LiveStore adapter with sync backend enabled by default.
 * Connects to hub's /sync/* endpoint for state synchronization.
 */

import { join } from "node:path";
import { makeAdapter } from "@livestore/adapter-node";
import { Effect } from "effect";
import { createDurableSyncBackend } from "@remy/livestore-sync-durable/client";

/**
 * Get hub URL from environment
 */
function getHubUrl(): string {
  return process.env.REMY_HUB_URL || "http://localhost:3100";
}

/**
 * Get data directory from environment
 */
function getDataDir(): string {
  const defaultDataDir = join(process.cwd(), ".data", "client");
  return process.env.REMY_DATA_DIR || defaultDataDir;
}

/**
 * Create LiveStore adapter
 *
 * Sync is enabled by default and connects to hub's /sync/* endpoint.
 * Uses full initial sync with 30s timeout for reliable state synchronization.
 */
export function createLiveStoreAdapter() {
  const dataDir = getDataDir();
  const hubUrl = getHubUrl();

  console.log(`[LiveStore] Sync enabled, connecting to ${hubUrl}/sync`);

  return makeAdapter({
    storage: { type: "fs", baseDirectory: dataDir },
    sync: {
      backend: (args: {
        storeId: string;
        clientId: string;
        payload: unknown;
      }) =>
        Effect.sync(() =>
          createDurableSyncBackend({
            baseUrl: `${hubUrl}/sync`,
            logId: "remy-hub",
          }),
        ),
      initialSync: { _tag: "Blocking", timeout: 30_000 },
    },
  });
}
