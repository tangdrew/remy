/**
 * LiveStore Sync Configuration for Hub
 *
 * This module configures the hub as a LiveStore client with sync capabilities:
 * 1. Creates a sync proxy server (routes to Durable Streams) for clients
 * 2. Provides a sync backend constructor for hub's LiveStore adapter
 * 3. Hub syncs DIRECTLY to Durable Streams (not through its own proxy)
 *
 * Architecture:
 * ```
 * Hub Store ──sync──► Durable Streams (direct, native protocol)
 *                            │
 * Clients ──sync──► Hub /sync/* ──► Durable Streams (via proxy)
 * ```
 *
 * Why hub syncs directly to DS:
 * - Avoids chicken-egg problem (store created before server)
 * - Hub is source of truth - doesn't need proxy's sequencer
 * - Simpler, more reliable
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
 * // 2. Create store with sync backend (syncs directly to DS)
 * const store = await createStore('./data', sync.syncOptions)
 *
 * // 3. Create server with sync proxy mounted (for clients)
 * const server = await createServer({
 *   store,
 *   sync: { ... }
 * })
 * ```
 */

import type { SyncBackendConstructor, SyncOptions } from "@livestore/common";
import { createDSNativeSyncBackend } from "@remy/livestore-sync-durable/client";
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
    // hubBaseUrl is kept in config for API compatibility but not used by hub's sync
    // (hub syncs directly to DS, clients use hub's /sync/* proxy)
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
  // Hub syncs DIRECTLY to Durable Streams using native DS protocol.
  // This avoids the chicken-egg problem where store needs proxy before server starts.
  // The sync proxy is only for clients (web, TUI) to connect through.
  const backendConstructor = ((_args: unknown) => {
    // Create backend that talks directly to Durable Streams
    const backend = createDSNativeSyncBackend({
      dsUrl: durableStreamsUrl,
      logId: "remy-hub", // Single log for all hub data
    });

    // Return the backend - connection check is non-blocking
    return Effect.succeed(backend);
  }) as unknown as SyncBackendConstructor;

  // Construct SyncOptions for LiveStore adapter
  const syncOptions: SyncOptions = {
    backend: backendConstructor,
    // Skip initial sync - hub IS the source of truth, it doesn't need to pull
    // Hub reloads from its local SQLite on restart, not from DS
    // Hub PUSHES events to DS so clients can pull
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
