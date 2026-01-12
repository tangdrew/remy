/**
 * Worker Heartbeat API Endpoint
 *
 * POST /api/workers/:id/heartbeat
 *
 * Updates worker status and last heartbeat timestamp.
 * Workers should call this endpoint every 30 seconds.
 * Part of Zero Sync migration Phase 4 - Worker HTTP API.
 *
 * @see docs/zero-sync-migration.md Section 7 & 9
 */

import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { createDrizzleDatabase } from '../../../db/drizzle-client'
import { workers } from '../../../db/drizzle-schema'
import { validateWorkerSecret } from './auth'

/**
 * Authenticate worker from Bearer token
 */
async function authenticateWorker(c: Context): Promise<string | null> {
  const authHeader = c.req.header('Authorization')
  if (!authHeader) {
    return null
  }

  // Extract worker ID from token (format: "Bearer worker:id:secret")
  const cleanToken = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader
  const parts = cleanToken.split(':')
  if (parts.length !== 3 || !parts[1] || !parts[2]) {
    return null
  }

  const workerId = parts[1]
  const secret = parts[2]

  // Validate secret against stored hash
  const isValid = await validateWorkerSecret(workerId, secret)
  if (!isValid) {
    return null
  }

  return workerId
}

/**
 * Update worker heartbeat
 *
 * Marks worker as online and updates last_heartbeat timestamp.
 */
export async function heartbeatHandler(c: Context) {
  const workerId = c.req.param('id')
  if (!workerId) {
    return c.json({ error: 'Missing worker ID' }, 400)
  }

  // Authenticate worker
  const authenticatedWorkerId = await authenticateWorker(c)
  if (!authenticatedWorkerId || authenticatedWorkerId !== workerId) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  try {
    const db = createDrizzleDatabase()
    const now = new Date().toISOString()

    await db
      .update(workers)
      .set({
        status: 'online',
        last_heartbeat: now,
      })
      .where(eq(workers.id, workerId))

    console.log(`[workers.heartbeat] Heartbeat updated for worker: ${workerId}`)

    return c.json({ success: true })
  } catch (error) {
    console.error('[workers.heartbeat] Error:', error)
    return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
  }
}
