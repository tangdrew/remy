/**
 * Worker Registry - manages worker connections, heartbeats, and timeout detection
 *
 * Workers register their tools and capabilities, send periodic heartbeats (every 30s),
 * and are marked offline if no heartbeat received for 90s.
 *
 * Uses Drizzle ORM with outbox pattern for reliable event publication.
 * Events are published using State Protocol format via stateSchema helpers.
 */

import type { WorkerRegisterEvent } from '@remy/core/protocol/worker'
import { stateSchema, type WorkerState } from '@remy/core/state/schema'
import type { Worker, WorkerStatus } from '@remy/core/types/worker'
import { asc, eq } from 'drizzle-orm'
import { hashSecret, timingSafeEqual } from '../auth.js'
import type { HubDatabase } from '../db/drizzle-client.js'
import { outbox, workers } from '../db/drizzle-schema.js'

/** Stream name for state events */
const STATE_STREAM = 'state:default'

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
 * Global database instance
 */
let _globalDb: HubDatabase | null = null

/**
 * Set the database instance
 */
export function setWorkersDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Workers database not initialized. Call setWorkersDatabase() first.')
  }
  return _globalDb
}

/**
 * Validate a worker's secret against the stored hash
 *
 * Uses timing-safe comparison to prevent timing attacks.
 *
 * @param workerId - Worker ID to validate
 * @param secret - Plain-text secret provided by worker
 * @returns true if secret matches, false otherwise
 */
export function validateWorkerSecret(workerId: string, secret: string): boolean {
  const db = getDb()

  // Fetch the worker's stored secret hash
  const row = db.select().from(workers).where(eq(workers.id, workerId)).get()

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
 * @param event - Worker registration event from protocol
 * @param secretHash - Hashed secret for authentication
 * @returns Registered worker entity
 */
export async function registerWorker(
  event: WorkerRegisterEvent,
  secretHash: string
): Promise<Worker> {
  const db = getDb()
  const now = new Date().toISOString()

  // Check if worker already exists
  const existing = db.select().from(workers).where(eq(workers.id, event.workerId)).get()

  if (existing) {
    // Update existing worker
    const oldWorkerState: WorkerState = {
      id: existing.id,
      name: existing.name,
      secret_hash: existing.secret_hash,
      platform: existing.platform,
      capabilities: existing.capabilities,
      tools: existing.tools,
      status: existing.status,
      last_heartbeat: existing.last_heartbeat,
      created_at: existing.created_at,
    }

    db.transaction((tx) => {
      tx.update(workers)
        .set({
          capabilities: JSON.stringify(event.capabilities),
          tools: JSON.stringify(event.tools),
          status: 'online',
          last_heartbeat: now,
        })
        .where(eq(workers.id, event.workerId))
        .run()

      // Create State Protocol update event
      const newWorkerState: WorkerState = {
        ...oldWorkerState,
        capabilities: JSON.stringify(event.capabilities),
        tools: JSON.stringify(event.tools),
        status: 'online',
        last_heartbeat: now,
      }

      const stateEvent = stateSchema.workers.update({
        value: newWorkerState,
        oldValue: oldWorkerState,
      })

      tx.insert(outbox)
        .values({
          stream_name: STATE_STREAM,
          event_json: JSON.stringify(stateEvent),
        })
        .run()
    })
  } else {
    // Insert new worker
    const workerData = {
      id: event.workerId,
      name: null,
      secret_hash: secretHash,
      capabilities: JSON.stringify(event.capabilities),
      tools: JSON.stringify(event.tools),
      status: 'online',
      last_heartbeat: now,
      created_at: now,
    }

    // Create State Protocol insert event
    const workerState: WorkerState = {
      id: workerData.id,
      name: workerData.name,
      secret_hash: workerData.secret_hash,
      platform: null,
      capabilities: workerData.capabilities,
      tools: workerData.tools,
      status: workerData.status,
      last_heartbeat: workerData.last_heartbeat,
      created_at: workerData.created_at,
    }

    const stateEvent = stateSchema.workers.insert({
      value: workerState,
    })

    db.transaction((tx) => {
      tx.insert(workers).values(workerData).run()

      tx.insert(outbox)
        .values({
          stream_name: STATE_STREAM,
          event_json: JSON.stringify(stateEvent),
        })
        .run()
    })
  }

  // Return the updated worker
  const row = db.select().from(workers).where(eq(workers.id, event.workerId)).get()
  if (!row) {
    throw new Error('Failed to register worker')
  }

  return mapWorkerRow(row)
}

/**
 * Update worker's last heartbeat timestamp
 *
 * @param workerId - Worker ID
 */
export async function updateHeartbeat(workerId: string): Promise<void> {
  const db = getDb()
  const now = new Date().toISOString()

  // Get current worker state for the update event
  const existing = db.select().from(workers).where(eq(workers.id, workerId)).get()
  if (!existing) {
    return
  }

  const oldWorkerState: WorkerState = {
    id: existing.id,
    name: existing.name,
    secret_hash: existing.secret_hash,
    platform: existing.platform,
    capabilities: existing.capabilities,
    tools: existing.tools,
    status: existing.status,
    last_heartbeat: existing.last_heartbeat,
    created_at: existing.created_at,
  }

  db.transaction((tx) => {
    tx.update(workers)
      .set({
        status: 'online',
        last_heartbeat: now,
      })
      .where(eq(workers.id, workerId))
      .run()

    // Create State Protocol update event
    const newWorkerState: WorkerState = {
      ...oldWorkerState,
      status: 'online',
      last_heartbeat: now,
    }

    const stateEvent = stateSchema.workers.update({
      value: newWorkerState,
      oldValue: oldWorkerState,
    })

    tx.insert(outbox)
      .values({
        stream_name: STATE_STREAM,
        event_json: JSON.stringify(stateEvent),
      })
      .run()
  })
}

/**
 * Get all currently online workers
 *
 * @returns List of online workers
 */
export function getOnlineWorkers(): Worker[] {
  const db = getDb()
  const rows = db
    .select()
    .from(workers)
    .where(eq(workers.status, 'online'))
    .orderBy(asc(workers.created_at))
    .all()

  return rows.map(mapWorkerRow)
}

/**
 * Find a worker that provides a specific tool
 *
 * @param toolName - Name of the tool to find
 * @returns Worker that provides the tool, or null if not found
 */
export function getWorkerByTool(toolName: string): Worker | null {
  const db = getDb()
  const rows = db.select().from(workers).where(eq(workers.status, 'online')).all()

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
 * @param timeoutMs - Timeout in milliseconds (default: 90000)
 * @returns Array of worker IDs that were marked offline
 */
export async function checkWorkerTimeouts(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<string[]> {
  const db = getDb()
  const cutoffTime = new Date(Date.now() - timeoutMs)
  const cutoffIso = cutoffTime.toISOString()

  // Get all online workers
  const rows = db.select().from(workers).where(eq(workers.status, 'online')).all()

  const timedOutIds: string[] = []

  for (const row of rows) {
    // Check if heartbeat is null or too old
    if (!row.last_heartbeat || row.last_heartbeat < cutoffIso) {
      // Build old state for update event
      const oldWorkerState: WorkerState = {
        id: row.id,
        name: row.name,
        secret_hash: row.secret_hash,
        platform: row.platform,
        capabilities: row.capabilities,
        tools: row.tools,
        status: row.status,
        last_heartbeat: row.last_heartbeat,
        created_at: row.created_at,
      }

      // Mark as offline
      db.transaction((tx) => {
        tx.update(workers).set({ status: 'offline' }).where(eq(workers.id, row.id)).run()

        // Create State Protocol update event
        const newWorkerState: WorkerState = {
          ...oldWorkerState,
          status: 'offline',
        }

        const stateEvent = stateSchema.workers.update({
          value: newWorkerState,
          oldValue: oldWorkerState,
        })

        tx.insert(outbox)
          .values({
            stream_name: STATE_STREAM,
            event_json: JSON.stringify(stateEvent),
          })
          .run()
      })

      timedOutIds.push(row.id)
    }
  }

  return timedOutIds
}

/**
 * Get a worker by ID
 *
 * @param workerId - Worker ID
 * @returns Worker or null if not found
 */
export function getWorker(workerId: string): Worker | null {
  const db = getDb()
  const row = db.select().from(workers).where(eq(workers.id, workerId)).get()

  if (!row) {
    return null
  }

  return mapWorkerRow(row)
}
