/**
 * LiveStore instance with DurableSyncBackend
 *
 * Creates and exports a LiveStore instance configured to sync with the hub
 * via the durable sync backend. This enables real-time synchronization of
 * threads, messages, approvals, and workers.
 */

import { makeAdapter } from '@livestore/adapter-node'
import { Effect } from 'effect'
import { createDurableSyncBackend } from '@remy/livestore-sync-durable/client'
import { join } from 'node:path'

/**
 * Get hub URL from environment
 */
function getHubUrl(): string {
  return process.env.REMY_HUB_URL || 'http://localhost:3000'
}

/**
 * Get data directory from environment
 */
function getDataDir(): string {
  const defaultDataDir = join(process.cwd(), '.data')
  return process.env.REMY_DATA_DIR || defaultDataDir
}

/**
 * Create LiveStore adapter with sync backend
 */
export function createLiveStoreAdapter() {
  const hubUrl = getHubUrl()
  const dataDir = getDataDir()

  // Create adapter with both local storage and sync
  // The backend is a factory function that LiveStore calls with store metadata
  const adapter = makeAdapter({
    storage: { type: 'fs', baseDirectory: dataDir },
    sync: {
      backend: (args: { storeId: string; clientId: string; payload: unknown }) =>
        Effect.sync(() =>
          createDurableSyncBackend({
            baseUrl: `${hubUrl}/v1/livestore`,
            logId: args.storeId,
          })
        ),
    },
  })

  return adapter
}
