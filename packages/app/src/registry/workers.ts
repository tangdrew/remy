/**
 * Worker Registry - manages worker connections, heartbeats, and timeout detection
 *
 * Workers register their tools and capabilities, send periodic heartbeats (every 30s),
 * and are marked offline if no heartbeat received for 90s.
 *
 * Uses Drizzle ORM with Postgres.
 */

import type { WorkerRegisterEvent, Worker, WorkerStatus } from '../types/worker.js'
import { asc, eq } from 'drizzle-orm'
import { hashSecret, timingSafeEqual } from '../lib/auth.js'
import { getDb, initDb } from '../db/instance.js'
import type { AppDatabase } from '../db/instance.js'
import { workers } from '../db/schema.js'

const DEFAULT_TIMEOUT_MS = 90_000 // 90 seconds

/**
 * Map database row to Worker type, handling JSON and timestamp conversions
 */
function mapWorkerRow(row: {
  readonly id: string
  readonly name: string | null
  readonly secret_hash: string
  readonly platform: unknown
  readonly capabilities: unknown
  readonly tools: unknown
  readonly status: string
  readonly last_heartbeat: string | null
  readonly created_at: string
}): Worker {
  return {
    id: row.id,
    name: row.name ?? null,
    secretHash: row.secret_hash,
    platform: row.platform as Record<string, unknown> | null,
    capabilities: (row.capabilities as string[]) ?? [],
    tools: row.tools as Array<{ name: string }> | null,
    status: row.status as WorkerStatus,
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  }
}

/**
 * @deprecated Use initDb() from "@/db/instance' instead.
 * Kept for backwards compatibility during migration.
 */
export function setWorkersDatabase(db: AppDatabase): void {
  initDb(db)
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
export async function validateWorkerSecret(workerId: string, secret: string): Promise<boolean> {
  const db = getDb()

  // Fetch the worker's stored secret hash
  const [row] = await db.select().from(workers).where(eq(workers.id, workerId)).limit(1)

  if (!row) {
    // Worker doesn't exist - hash a dummy value to prevent timing attacks
    await hashSecret('dummy-secret-to-prevent-timing-attack')
    return false
  }

  const storedHash = row.secret_hash
  const providedHash = await hashSecret(secret)

  // Use timing-safe comparison
  return timingSafeEqual(storedHash, providedHash)
}

/**
 * Register a new worker or update existing registration
 *
 * @param event - Worker registration event from protocol
 * @param secretHash - Hashed secret for authentication
 * @param displayName - Optional display name for new workers (e.g., hostname)
 * @returns Registered worker entity
 */
export async function registerWorker(
  event: WorkerRegisterEvent,
  secretHash: string,
  displayName?: string
): Promise<Worker> {
  const db = getDb()
  const now = new Date().toISOString()

  // Check if worker already exists
  const [existing] = await db.select().from(workers).where(eq(workers.id, event.workerId)).limit(1)

  if (existing) {
    // Update existing worker (set name if not already set)
    await db
      .update(workers)
      .set({
        name: existing.name ?? displayName ?? null,
        capabilities: event.capabilities,
        tools: event.tools,
        status: 'online',
        last_heartbeat: now,
      })
      .where(eq(workers.id, event.workerId))
  } else {
    // Insert new worker
    await db.insert(workers).values({
      id: event.workerId,
      name: displayName ?? null,
      secret_hash: secretHash,
      capabilities: event.capabilities,
      tools: event.tools,
      status: 'online',
      last_heartbeat: now,
      created_at: now,
    })
  }

  // Return the updated worker
  const [row] = await db.select().from(workers).where(eq(workers.id, event.workerId)).limit(1)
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

  await db
    .update(workers)
    .set({
      status: 'online',
      last_heartbeat: now,
    })
    .where(eq(workers.id, workerId))
}

/**
 * Get all currently online workers
 *
 * @returns List of online workers
 */
export async function getOnlineWorkers(): Promise<Worker[]> {
  const db = getDb()
  const rows = await db
    .select()
    .from(workers)
    .where(eq(workers.status, 'online'))
    .orderBy(asc(workers.created_at))

  return rows.map(mapWorkerRow)
}

/**
 * Find a worker that provides a specific tool
 *
 * @param toolName - Name of the tool to find
 * @returns Worker that provides the tool, or null if not found
 */
export async function getWorkerByTool(toolName: string): Promise<Worker | null> {
  const db = getDb()
  const rows = await db.select().from(workers).where(eq(workers.status, 'online'))

  for (const row of rows) {
    if (row.tools) {
      const tools = row.tools as Array<{ name: string }>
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
  const cutoffTime = new Date(Date.now() - timeoutMs).toISOString()

  // Get all online workers
  const rows = await db.select().from(workers).where(eq(workers.status, 'online'))

  const timedOutIds: string[] = []

  for (const row of rows) {
    // Check if heartbeat is null or too old (string comparison works for ISO dates)
    if (!row.last_heartbeat || row.last_heartbeat < cutoffTime) {
      // Mark as offline
      await db.update(workers).set({ status: 'offline' }).where(eq(workers.id, row.id))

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
export async function getWorker(workerId: string): Promise<Worker | null> {
  const db = getDb()
  const [row] = await db.select().from(workers).where(eq(workers.id, workerId)).limit(1)

  if (!row) {
    return null
  }

  return mapWorkerRow(row)
}
