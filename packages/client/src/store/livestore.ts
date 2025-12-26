/**
 * LiveStore adapter configuration
 *
 * Creates a LiveStore adapter with sync backend enabled by default.
 * Connects directly to Hub for state synchronization.
 */

import { join } from "node:path";
import { makeAdapter } from "@livestore/adapter-node";
import { Effect } from "effect";
import { createHubSyncBackend } from "@remy/hub/sync-client";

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
 * Sync is enabled by default and connects directly to Hub.
 * Uses full initial sync with 30s timeout for reliable state synchronization.
 */
export function createLiveStoreAdapter() {
  const dataDir = getDataDir();
  const hubUrl = getHubUrl();

  console.log(`[LiveStore] Sync enabled, connecting to ${hubUrl}`);

  return makeAdapter({
    storage: { type: "fs", baseDirectory: dataDir },
    sync: {
      backend: (_args: {
        storeId: string;
        clientId: string;
        payload: unknown;
      }) =>
        Effect.sync(() =>
          createHubSyncBackend({
            hubUrl,
          }),
        ),
      initialSyncOptions: { _tag: "Blocking", timeout: 30_000 },
    },
  });
}
