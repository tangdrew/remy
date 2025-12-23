/**
 * LiveStore adapter configuration
 *
 * Creates a LiveStore adapter with optional sync backend.
 * Sync is only enabled when REMY_SYNC_ENABLED=1 is set.
 *
 * For local development without Durable Streams, the client runs
 * in local-only mode with filesystem persistence.
 */

import { join } from 'node:path'
import { makeAdapter } from '@livestore/adapter-node'

/**
 * Get hub URL from environment
 */
function getHubUrl(): string {
  return process.env.REMY_HUB_URL || 'http://localhost:3100'
}

/**
 * Get data directory from environment
 */
function getDataDir(): string {
  const defaultDataDir = join(process.cwd(), '.data', 'client')
  return process.env.REMY_DATA_DIR || defaultDataDir
}

/**
 * Check if sync is enabled
 * Sync requires Durable Streams server to be running
 */
function isSyncEnabled(): boolean {
  return process.env.REMY_SYNC_ENABLED === '1'
}

/**
 * Create LiveStore adapter
 *
 * By default, runs in local-only mode with filesystem persistence.
 * Set REMY_SYNC_ENABLED=1 to enable sync with hub via Durable Streams.
 */
export function createLiveStoreAdapter() {
  const dataDir = getDataDir()
  const syncEnabled = isSyncEnabled()

  if (syncEnabled) {
    // Dynamic import to avoid loading sync dependencies when not needed
    const { Effect } = require('effect')
    const { createDurableSyncBackend } = require('@remy/livestore-sync-durable/client')
    const hubUrl = getHubUrl()

    console.log(`[LiveStore] Sync enabled, connecting to ${hubUrl}/sync`)

    return makeAdapter({
      storage: { type: 'fs', baseDirectory: dataDir },
      sync: {
        backend: (args: { storeId: string; clientId: string; payload: unknown }) =>
          Effect.sync(() =>
            createDurableSyncBackend({
              baseUrl: `${hubUrl}/sync`,
              logId: args.storeId,
            })
          ),
      },
    })
  }

  // Local-only mode (default)
  console.log(`[LiveStore] Running in local-only mode (set REMY_SYNC_ENABLED=1 to enable sync)`)

  return makeAdapter({
    storage: { type: 'fs', baseDirectory: dataDir },
  })
}
