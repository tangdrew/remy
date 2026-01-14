/**
 * Worker HTTP API Endpoints
 *
 * Replaces SSE-based worker protocol with HTTP polling.
 * Part of Zero Sync migration Phase 4.
 *
 * Endpoints:
 * - POST /api/workers/register - Register worker and update capabilities
 * - POST /api/workers/:id/heartbeat - Update worker heartbeat
 * - GET /api/workers/:id/poll-tasks - Long-poll for pending tasks (30s timeout)
 * - POST /api/workers/:id/submit-result - Submit tool call result
 */

import type { ToolResultEvent, WorkerRegisterEvent } from '@remy/core/protocol/worker'
import { and, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { hashSecret, validateBearerToken } from '../auth'
import type { HubDatabase } from '../db/drizzle-client'
import { toolCalls, workers } from '../db/drizzle-schema'
import {
  claimToolCall,
  completeToolCall,
  failToolCall,
  getPendingToolCalls,
} from '../db/queries/message-parts'
import { handleWorkerResult } from '../mcp/executor'
import { registerWorker, updateHeartbeat, validateWorkerSecret } from '../registry/workers'

/**
 * Create worker API router
 */
export function createWorkerRouter(db: HubDatabase, refreshTools: () => Promise<void>) {
  const app = new Hono()

  /**
   * Authenticate worker from Bearer token
   */
  async function authenticateWorker(c: Context): Promise<string | null> {
    const authHeader = c.req.header('Authorization')
    if (!authHeader) {
      return null
    }

    const tokenInfo = await validateBearerToken(authHeader)
    if (!tokenInfo || tokenInfo.type !== 'worker') {
      return null
    }

    // Extract secret from token (format: "Bearer worker:id:secret")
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
   * POST /api/workers/register
   * Register worker or update existing registration
   *
   * Body: { workerId, tools, capabilities, platform }
   */
  app.post('/register', async (c) => {
    try {
      const body = (await c.req.json()) as WorkerRegisterEvent
      const { workerId, tools, capabilities, platform } = body

      if (!workerId) {
        return c.json({ error: 'Missing workerId' }, 400)
      }

      // For registration, we accept the secret from the body or generate a hash
      // In practice, workers should provide their secret in the Authorization header
      const authHeader = c.req.header('Authorization')
      let secretHash: string

      if (authHeader) {
        // Extract secret from Authorization header
        const cleanToken = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader
        const parts = cleanToken.split(':')
        if (parts.length === 3 && parts[2]) {
          const secret = parts[2]
          secretHash = hashSecret(secret)
        } else {
          return c.json({ error: 'Invalid Authorization header format' }, 401)
        }
      } else if (body.secretHash) {
        // Use provided hash (for backward compatibility)
        secretHash = body.secretHash
      } else {
        return c.json({ error: 'Missing authentication credentials' }, 401)
      }

      // Register worker using existing registry function
      // Use hostname from platform info as display name for new workers
      const displayName = platform?.hostname
      const worker = await registerWorker(
        {
          type: 'register',
          workerId,
          tools: tools || [],
          capabilities: capabilities || [],
          platform,
        },
        secretHash,
        displayName
      )

      // Refresh worker tools after successful registration
      await refreshTools()

      return c.json({ success: true, worker })
    } catch (error) {
      console.error('[workers.register] Error:', error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * POST /api/workers/:id/heartbeat
   * Update worker status and lastHeartbeat
   */
  app.post('/:id/heartbeat', async (c) => {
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
      await updateHeartbeat(workerId)
      return c.json({ success: true })
    } catch (error) {
      console.error('[workers.heartbeat] Error:', error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * GET /api/workers/:id/poll-tasks
   * Long-polling endpoint for pending tasks (30s timeout)
   *
   * Returns pending tool_call message parts.
   * Claims returned tasks for this worker with 'streaming' status.
   */
  app.get('/:id/poll-tasks', async (c) => {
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
      const POLL_TIMEOUT_MS = 30_000 // 30 seconds
      const POLL_INTERVAL_MS = 1_000 // Check every 1 second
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
            return c.json({ tasks })
          }
        }

        // Wait before next check
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      }

      // Timeout - return empty array
      return c.json({ tasks: [] })
    } catch (error) {
      console.error('[workers.poll-tasks] Error:', error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  /**
   * POST /api/workers/:id/submit-result
   * Submit tool call result
   *
   * Body: { partId, result?, error? }
   * Updates message_parts status and marks tool_call as completed or error.
   */
  app.post('/:id/submit-result', async (c) => {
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
      const body = await c.req.json()
      const { partId, result, error: toolError } = body

      console.log(`[workers.submit-result] Received result for partId=${partId}`)

      if (!partId) {
        console.error('[workers.submit-result] Missing partId in body:', body)
        return c.json({ error: 'Missing partId' }, 400)
      }

      // Update part with result or error
      if (toolError) {
        console.log(`[workers.submit-result] Marking part ${partId} as failed`)
        await failToolCall(partId, toolError)
      } else {
        console.log(`[workers.submit-result] Marking part ${partId} as completed`)
        await completeToolCall(partId, result)
      }

      return c.json({ ok: true })
    } catch (error) {
      console.error('[workers.submit-result] Error:', error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  return app
}
