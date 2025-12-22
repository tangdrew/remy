/**
 * Worker Registry - manages worker connections, heartbeats, and timeout detection
 *
 * Workers register their tools and capabilities, send periodic heartbeats (every 30s),
 * and are marked offline if no heartbeat received for 90s.
 */

import type { WorkerRegisterEvent } from "@remy/core/protocol/worker";
import type { Worker } from "@remy/core/types/worker";
import type { Database } from "../db/client.js";
import { hashSecret, timingSafeEqual } from "../auth.js";

const DEFAULT_TIMEOUT_MS = 90_000; // 90 seconds

/**
 * Validate a worker's secret against the stored hash
 *
 * Uses timing-safe comparison to prevent timing attacks.
 *
 * @param db - Database instance
 * @param workerId - Worker ID to validate
 * @param secret - Plain-text secret provided by worker
 * @returns true if secret matches, false otherwise
 */
export async function validateWorkerSecret(
  db: Database,
  workerId: string,
  secret: string,
): Promise<boolean> {
  // Fetch the worker's stored secret hash
  const result = await db.query<{ secret_hash: string }>(
    "SELECT secret_hash FROM workers WHERE id = $1",
    [workerId],
  );

  if (result.rows.length === 0 || !result.rows[0]) {
    // Worker doesn't exist - hash a dummy value to prevent timing attacks
    hashSecret("dummy-secret-to-prevent-timing-attack");
    return false;
  }

  const storedHash = result.rows[0].secret_hash;
  const providedHash = hashSecret(secret);

  // Use timing-safe comparison
  return timingSafeEqual(storedHash, providedHash);
}

/**
 * Register a new worker or update existing registration
 *
 * @param db - Database instance
 * @param event - Worker registration event from protocol
 * @param secretHash - Hashed secret for authentication
 * @returns Registered worker entity
 */
export async function registerWorker(
  db: Database,
  event: WorkerRegisterEvent,
  secretHash: string,
): Promise<Worker> {
  const now = new Date();

  // Check if worker already exists
  const existing = await db.query<Worker>(
    "SELECT * FROM workers WHERE id = $1",
    [event.workerId],
  );

  if (existing.rows.length > 0) {
    // Update existing worker
    const result = await db.query<Worker>(
      `UPDATE workers 
       SET capabilities = $1,
           tools = $2,
           status = 'online',
           last_heartbeat = $3,
           secret_hash = $4
       WHERE id = $5
       RETURNING *`,
      [
        event.capabilities,
        JSON.stringify(event.tools),
        now,
        secretHash,
        event.workerId,
      ],
    );

    return mapWorkerRow(result.rows[0]);
  }

  // Insert new worker
  const result = await db.query<Worker>(
    `INSERT INTO workers (id, secret_hash, capabilities, tools, status, last_heartbeat, created_at)
     VALUES ($1, $2, $3, $4, 'online', $5, $6)
     RETURNING *`,
    [
      event.workerId,
      secretHash,
      event.capabilities,
      JSON.stringify(event.tools),
      now,
      now,
    ],
  );

  return mapWorkerRow(result.rows[0]);
}

/**
 * Update worker's last heartbeat timestamp
 *
 * @param db - Database instance
 * @param workerId - Worker ID
 */
export async function updateHeartbeat(
  db: Database,
  workerId: string,
): Promise<void> {
  const now = new Date();

  await db.query(
    `UPDATE workers 
     SET last_heartbeat = $1,
         status = 'online'
     WHERE id = $2`,
    [now, workerId],
  );
}

/**
 * Get all currently online workers
 *
 * @param db - Database instance
 * @returns List of online workers
 */
export async function getOnlineWorkers(db: Database): Promise<Worker[]> {
  const result = await db.query<Worker>(
    `SELECT * FROM workers WHERE status = 'online' ORDER BY created_at`,
  );

  return result.rows.map(mapWorkerRow);
}

/**
 * Find a worker that provides a specific tool
 *
 * @param db - Database instance
 * @param toolName - Name of the tool to find
 * @returns Worker that provides the tool, or null if not found
 */
export async function getWorkerByTool(
  db: Database,
  toolName: string,
): Promise<Worker | null> {
  // Query workers with JSONB contains check for tool name
  const result = await db.query<Worker>(
    `SELECT * FROM workers 
     WHERE status = 'online' 
     AND tools::jsonb @> $1::jsonb
     LIMIT 1`,
    [JSON.stringify([{ name: toolName }])],
  );

  if (result.rows.length === 0) {
    return null;
  }

  return mapWorkerRow(result.rows[0]);
}

/**
 * Check for workers that have exceeded the heartbeat timeout and mark them offline
 *
 * @param db - Database instance
 * @param timeoutMs - Timeout in milliseconds (default: 90000)
 * @returns Array of worker IDs that were marked offline
 */
export async function checkWorkerTimeouts(
  db: Database,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<string[]> {
  const cutoffTime = new Date(Date.now() - timeoutMs);

  const result = await db.query<{ id: string }>(
    `UPDATE workers
     SET status = 'offline'
     WHERE status = 'online'
     AND (last_heartbeat IS NULL OR last_heartbeat < $1)
     RETURNING id`,
    [cutoffTime],
  );

  return result.rows.map((row) => row.id);
}

/**
 * Map database row to Worker type, handling JSON and timestamp conversions
 */
function mapWorkerRow(row: any): Worker {
  return {
    id: row.id,
    name: row.name ?? null,
    secretHash: row.secret_hash,
    platform: row.platform
      ? typeof row.platform === "string"
        ? JSON.parse(row.platform)
        : row.platform
      : null,
    capabilities: row.capabilities ?? [],
    tools: row.tools
      ? typeof row.tools === "string"
        ? JSON.parse(row.tools)
        : row.tools
      : null,
    status: row.status,
    lastHeartbeat: row.last_heartbeat ? new Date(row.last_heartbeat) : null,
    createdAt: new Date(row.created_at),
  };
}
