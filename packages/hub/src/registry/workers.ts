/**
 * Worker Registry - manages worker connections, heartbeats, and timeout detection
 *
 * Workers register their tools and capabilities, send periodic heartbeats (every 30s),
 * and are marked offline if no heartbeat received for 90s.
 */

import type { WorkerRegisterEvent } from '@remy/core/protocol/worker'
import type { Worker, WorkerStatus } from '@remy/core/types/worker'
import { hashSecret, timingSafeEqual } from '../auth.js'
import type { Store } from '../db/client.js'
import { commitWithSync, events, tables } from '../db/client.js'

const DEFAULT_TIMEOUT_MS = 90_000 // 90 seconds

/**
 * Map database row to Worker type, handling JSON and timestamp conversions
 */
function mapWorkerRow(row: {
  readonly id: string
  readonly name: string | null
  readonly secret_hash: string
  readonly platform: string | null
  readonly capabilities: string | null
  readonly tools: string | null
  readonly status: string
  readonly last_heartbeat: string | null
  readonly created_at: string
}): Worker {
  return {
    id: row.id,
    name: row.name ?? null,
    secretHash: row.secret_hash,
    platform: row.platform ? JSON.parse(row.platform) : null,
    capabilities: row.capabilities ? JSON.parse(row.capabilities) : [],
    tools: row.tools ? JSON.parse(row.tools) : null,
    status: row.status as WorkerStatus,
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * Validate a worker's secret against the stored hash
 *
 * Uses timing-safe comparison to prevent timing attacks.
 *
 * @param store - Store instance
 * @param workerId - Worker ID to validate
 * @param secret - Plain-text secret provided by worker
 * @returns true if secret matches, false otherwise
 */
export function validateWorkerSecret(store: Store, workerId: string, secret: string): boolean {
  // Fetch the worker's stored secret hash
  const row = store.query(tables.workers.where({ id: workerId }).first())

  if (!row) {
    // Worker doesn't exist - hash a dummy value to prevent timing attacks
    hashSecret('dummy-secret-to-prevent-timing-attack')
    return false
  }

  const storedHash = row.secret_hash
  const providedHash = hashSecret(secret)

  // Use timing-safe comparison
  return timingSafeEqual(storedHash, providedHash)
}

/**
 * Register a new worker or update existing registration
 *
 * @param store - Store instance
 * @param event - Worker registration event from protocol
 * @param secretHash - Hashed secret for authentication
 * @returns Registered worker entity
 */
export async function registerWorker(
  store: Store,
  event: WorkerRegisterEvent,
  secretHash: string
): Promise<Worker> {
  const now = new Date().toISOString()

  // Check if worker already exists
  const existing = store.query(tables.workers.where({ id: event.workerId }).first())

  if (existing) {
    // Update existing worker
    await commitWithSync(
      store,
      events.workerUpdated({
        id: event.workerId,
        capabilities: JSON.stringify(event.capabilities),
        tools: JSON.stringify(event.tools),
        status: 'online',
        last_heartbeat: now,
      })
    )
  } else {
    // Insert new worker
    await commitWithSync(
      store,
      events.workerRegistered({
        id: event.workerId,
        // WorkerRegisterEvent doesn't have a name field
        name: undefined,
        secret_hash: secretHash,
        capabilities: JSON.stringify(event.capabilities),
        tools: JSON.stringify(event.tools),
        status: 'online',
        last_heartbeat: now,
        created_at: now,
      })
    )
  }

  // Return the updated worker
  const row = store.query(tables.workers.where({ id: event.workerId }).first())
  if (!row) {
    throw new Error('Failed to register worker')
  }

  return mapWorkerRow(row)
}

/**
 * Update worker's last heartbeat timestamp
 *
 * @param store - Store instance
 * @param workerId - Worker ID
 */
export async function updateHeartbeat(store: Store, workerId: string): Promise<void> {
  const now = new Date().toISOString()

  await commitWithSync(
    store,
    events.workerUpdated({
      id: workerId,
      status: 'online',
      last_heartbeat: now,
    })
  )
}

/**
 * Get all currently online workers
 *
 * @param store - Store instance
 * @returns List of online workers
 */
export function getOnlineWorkers(store: Store): Worker[] {
  const rows = store.query(tables.workers.where({ status: 'online' }).orderBy('created_at', 'asc'))

  return rows.map(mapWorkerRow)
}

/**
 * Find a worker that provides a specific tool
 *
 * Note: LiveStore doesn't support JSONB contains, so we filter in memory
 *
 * @param store - Store instance
 * @param toolName - Name of the tool to find
 * @returns Worker that provides the tool, or null if not found
 */
export function getWorkerByTool(store: Store, toolName: string): Worker | null {
  const rows = store.query(tables.workers.where({ status: 'online' }))

  for (const row of rows) {
    if (row.tools) {
      const tools = JSON.parse(row.tools) as Array<{ name: string }>
      if (tools.some((t) => t.name === toolName)) {
        return mapWorkerRow(row)
      }
    }
  }

  return null
}

/**
 * Check for workers that have exceeded the heartbeat timeout and mark them offline
 *
 * @param store - Store instance
 * @param timeoutMs - Timeout in milliseconds (default: 90000)
 * @returns Array of worker IDs that were marked offline
 */
export async function checkWorkerTimeouts(
  store: Store,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<string[]> {
  const cutoffTime = new Date(Date.now() - timeoutMs)
  const cutoffIso = cutoffTime.toISOString()

  // Get all online workers
  const rows = store.query(tables.workers.where({ status: 'online' }))

  const timedOutIds: string[] = []

  for (const row of rows) {
    // Check if heartbeat is null or too old
    if (!row.last_heartbeat || row.last_heartbeat < cutoffIso) {
      // Mark as offline
      await commitWithSync(
        store,
        events.workerUpdated({
          id: row.id,
          status: 'offline',
        })
      )
      timedOutIds.push(row.id)
    }
  }

  return timedOutIds
}

/**
 * Get a worker by ID
 *
 * @param store - Store instance
 * @param workerId - Worker ID
 * @returns Worker or null if not found
 */
export function getWorker(store: Store, workerId: string): Worker | null {
  const row = store.query(tables.workers.where({ id: workerId }).first())

  if (!row) {
    return null
  }

  return mapWorkerRow(row)
}
