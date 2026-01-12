/**
 * Worker Task Polling API Endpoint
 *
 * GET /api/workers/:id/poll-tasks
 *
 * Long-polling endpoint for workers to fetch pending tasks.
 * Returns pending tool_call message parts and claims them for the worker.
 * Implements 30-second long-polling with 1-second check intervals.
 * Part of Zero Sync migration Phase 4 - Worker HTTP API.
 *
 * @see docs/zero-sync-migration.md Section 7 & 9
 */

import { and, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { createDrizzleDatabase } from '../../../db/drizzle-client'
import { messageParts } from '../../../db/drizzle-schema'
import { validateWorkerSecret } from './auth'

const POLL_TIMEOUT_MS = 30_000 // 30 seconds
const POLL_INTERVAL_MS = 1_000 // Check every 1 second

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
 * Get pending tool call message parts
 */
async function getPendingToolCalls(limit: number) {
  const db = createDrizzleDatabase()

  const rows = await db
    .select()
    .from(messageParts)
    .where(and(eq(messageParts.type, 'tool_call'), eq(messageParts.status, 'pending')))
    .orderBy(messageParts.created_at)
    .limit(limit)

  return rows
}

/**
 * Claim a tool call for a worker
 */
async function claimToolCall(partId: string, workerId: string) {
  const db = createDrizzleDatabase()
  const now = new Date().toISOString()

  // Check if part exists and is pending
  const [existing] = await db
    .select()
    .from(messageParts)
    .where(eq(messageParts.id, partId))
    .limit(1)

  if (!existing || existing.status !== 'pending' || existing.type !== 'tool_call') {
    return null
  }

  // Update part to claim it
  const [updated] = await db
    .update(messageParts)
    .set({
      worker_id: workerId,
      status: 'streaming',
      started_at: now,
    })
    .where(eq(messageParts.id, partId))
    .returning()

  return updated
}

/**
 * Poll for pending tasks (with long-polling)
 *
 * Workers call this endpoint to fetch tasks. It will:
 * 1. Check for pending tool_call parts
 * 2. If found, claim them and return immediately
 * 3. If not found, wait and check again (up to 30s total)
 * 4. Return empty array after timeout
 */
export async function pollHandler(c: Context) {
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
    const startTime = Date.now()

    // Long-polling loop
    while (Date.now() - startTime < POLL_TIMEOUT_MS) {
      // Query pending tool_call parts
      const pendingParts = await getPendingToolCalls(10)

      if (pendingParts.length > 0) {
        // Claim tasks for this worker
        const tasks = []
        for (const part of pendingParts) {
          const claimed = await claimToolCall(part.id, workerId)
          if (claimed) {
            tasks.push({
              // Return both partId (for result submission) and callId (for worker tracking)
              partId: part.id,
              callId: part.tool_call_id || part.id, // Use tool_call_id if available
              tool: part.tool_name,
              arguments: part.tool_arguments,
            })
          }
        }

        if (tasks.length > 0) {
          console.log(`[workers.poll] Returning ${tasks.length} tasks to worker: ${workerId}`)
          return c.json({ tasks })
        }
      }

      // Wait before next check
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
    }

    // Timeout - return empty array
    console.log(`[workers.poll] Timeout reached for worker: ${workerId}`)
    return c.json({ tasks: [] })
  } catch (error) {
    console.error('[workers.poll] Error:', error)
    return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
  }
}
