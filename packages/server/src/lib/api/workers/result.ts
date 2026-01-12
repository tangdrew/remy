/**
 * Worker Result Submission API Endpoint
 *
 * POST /api/workers/:id/submit-result
 *
 * Handles tool call result submissions from workers.
 * Updates message_parts with result or error and marks as completed/failed.
 * Part of Zero Sync migration Phase 4 - Worker HTTP API.
 *
 * @see docs/zero-sync-migration.md Section 7 & 9
 */

import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { createDrizzleDatabase } from '../../../db/drizzle-client'
import { messageParts } from '../../../db/drizzle-schema'
import { validateWorkerSecret } from './auth'

export interface SubmitResultBody {
  partId: string
  result?: unknown
  error?: unknown
}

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
 * Complete tool call with success
 */
async function completeToolCall(partId: string, result: unknown) {
  const db = createDrizzleDatabase()
  const now = new Date().toISOString()

  const [updated] = await db
    .update(messageParts)
    .set({
      status: 'completed',
      tool_result: result as Record<string, unknown>,
      completed_at: now,
    })
    .where(eq(messageParts.id, partId))
    .returning()

  return updated
}

/**
 * Fail tool call with error
 */
async function failToolCall(partId: string, error: unknown) {
  const db = createDrizzleDatabase()
  const now = new Date().toISOString()

  const [updated] = await db
    .update(messageParts)
    .set({
      status: 'error',
      tool_error: error as Record<string, unknown>,
      completed_at: now,
    })
    .where(eq(messageParts.id, partId))
    .returning()

  return updated
}

/**
 * Submit tool call result
 *
 * Accepts either a successful result or an error.
 * Updates the message part status accordingly.
 */
export async function resultHandler(c: Context) {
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
    const body = (await c.req.json()) as SubmitResultBody
    const { partId, result, error: toolError } = body

    console.log(`[workers.result] Received result for partId=${partId}`)

    if (!partId) {
      console.error('[workers.result] Missing partId in body:', body)
      return c.json({ error: 'Missing partId' }, 400)
    }

    // Update part with result or error
    if (toolError) {
      console.log(`[workers.result] Marking part ${partId} as failed`)
      await failToolCall(partId, toolError)
    } else {
      console.log(`[workers.result] Marking part ${partId} as completed`)
      await completeToolCall(partId, result)
    }

    return c.json({ ok: true })
  } catch (error) {
    console.error('[workers.result] Error:', error)
    return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
  }
}
