/**
 * LiveStore Sync Configuration for Hub
 *
 * This module configures the hub as a LiveStore client with sync capabilities:
 * 1. Creates a sync proxy server (routes to Durable Streams)
 * 2. Provides a sync backend constructor for LiveStore adapter
 * 3. Hub's store uses this backend to persist events to Durable Streams
 *
 * Architecture:
 * Hub Store -> Sync Backend (client) -> Sync Proxy (server) -> Durable Streams
 *
 * Usage Example:
 * ```typescript
 * import { createHubSync, createStore, createServer } from '@remy/hub'
 *
 * // 1. Create sync configuration
 * const sync = createHubSync({
 *   durableStreamsUrl: 'http://localhost:4437',
 *   durableStreamsToken: process.env.DS_TOKEN || '',
 *   hubBaseUrl: 'http://localhost:3000',
 * })
 *
 * // 2. Create store with sync backend
 * const store = await createStore('./data', sync.syncOptions)
 *
 * // 3. Create server with sync proxy mounted
 * const server = await createServer({
 *   store,
 *   sync: {
 *     durableStreamsUrl: 'http://localhost:4437',
 *     durableStreamsToken: process.env.DS_TOKEN || '',
 *     hubBaseUrl: 'http://localhost:3000',
 *   }
 * })
 * ```
 */

import type { SyncBackendConstructor, SyncOptions } from "@livestore/common";
import { createDurableSyncBackend } from "@remy/livestore-sync-durable/client";
import { createSyncProxyServer } from "@remy/livestore-sync-durable/server";
import { Effect } from "effect";

/**
 * Configuration for hub sync
 */
export interface HubSyncConfig {
  /** Durable Streams endpoint URL */
  durableStreamsUrl: string;
  /** Durable Streams authentication token */
  durableStreamsToken: string;
  /** Hub server base URL (for sync backend to connect back) */
  hubBaseUrl: string;
  /** Enable CORS on sync proxy (default: true) */
  cors?: boolean;
}

/**
 * Create sync proxy server and sync options for hub
 *
 * This creates:
 * - A Hono app with sync proxy routes (to be mounted in hub server)
 * - SyncOptions with a backend constructor that LiveStore can use
 *
 * @param config - Sync configuration
 * @returns Proxy server app and sync options
 */
export function createHubSync(config: HubSyncConfig) {
  const {
    durableStreamsUrl,
    durableStreamsToken,
    hubBaseUrl,
    cors = true,
  } = config;

  // Create sync proxy server (will be mounted at /sync in hub)
  const proxyServer = createSyncProxyServer({
    endpoint: durableStreamsUrl,
    token: durableStreamsToken,
    cors,
  });

  // Create sync backend constructor for LiveStore
  // This function will be called by LiveStore adapter with storeId/clientId
  //
  // IMPORTANT: Hub connects through its OWN sync proxy at /sync/*, not directly to DS.
  // This ensures all sync operations go through our sequencer for proper ordering.
  // The sync proxy translates our LiveStore events to/from Durable Streams format.
  const backendConstructor = ((_args: unknown) => {
    // Return Effect that creates the sync backend
    // Connect to hub's own sync proxy endpoint
    const backend = createDurableSyncBackend({
      baseUrl: `${hubBaseUrl}/sync`,
      logId: "remy-hub", // Single log for all hub data
    });

    // Don't verify connection here - the sync proxy may not be mounted yet
    // LiveStore will handle connection errors gracefully with retries
    return Effect.succeed(backend);
  }) as unknown as SyncBackendConstructor;

  // Construct SyncOptions for LiveStore adapter
  const syncOptions: SyncOptions = {
    backend: backendConstructor,
    // Skip initial sync - hub IS the source of truth, it doesn't need to pull
    // Hub will PUSH events to Durable Streams so clients can sync
    // If hub restarts, it reloads from its local SQLite, not from DS
    initialSyncOptions: { _tag: "Skip" },
    onSyncError: "ignore", // Don't crash hub on sync errors
  };

  return {
    /** Hono app for sync proxy routes */
    proxyApp: proxyServer.app,
    /** Sync options for hub's LiveStore adapter */
    syncOptions,
    /** Store instance from proxy (for direct access if needed) */
    proxyStore: proxyServer.store,
    /** Sequencer instance from proxy (for direct access if needed) */
    proxySequencer: proxyServer.sequencer,
  };
}
