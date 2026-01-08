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

import type { Context } from 'hono'
import { Hono } from 'hono'
import { eq, and } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client'
import { toolCalls, workers } from '../db/drizzle-schema'
import { hashSecret, validateBearerToken } from '../auth'
import { registerWorker, updateHeartbeat, validateWorkerSecret } from '../registry/workers'
import { handleWorkerResult } from '../mcp/executor'
import { StreamManager } from '../streams'
import type { WorkerRegisterEvent, ToolResultEvent } from '@remy/core/protocol/worker'

/**
 * Create worker API router
 */
export function createWorkerRouter(
  db: HubDatabase,
  streams: StreamManager,
  refreshTools: () => Promise<void>
) {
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
      const worker = await registerWorker(
        {
          type: 'register',
          workerId,
          tools: tools || [],
          capabilities: capabilities || [],
          platform,
        },
        secretHash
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
   * Returns pending tool calls assigned to this worker.
   * Marks returned tasks as 'running' with startedAt timestamp.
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
        // Query pending tasks for this worker
        const pendingTasks = await db
          .select()
          .from(toolCalls)
          .where(and(eq(toolCalls.worker_id, workerId), eq(toolCalls.status, 'pending')))
          .limit(10) // Return up to 10 tasks at a time

        if (pendingTasks.length > 0) {
          // Mark tasks as running
          const now = new Date().toISOString()
          const taskIds = pendingTasks.map((task) => task.id)

          for (const task of pendingTasks) {
            await db
              .update(toolCalls)
              .set({
                status: 'running',
                started_at: now,
              })
              .where(eq(toolCalls.id, task.id))
          }

          // Return tasks
          return c.json({
            tasks: pendingTasks.map((task) => ({
              callId: task.id,
              tool: task.tool,
              arguments: task.arguments,
            })),
          })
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
   * Body: { callId, result?, error? }
   * Updates tool_calls status and notifies agent loop via handleWorkerResult()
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
      const { callId, result, error } = body

      if (!callId) {
        return c.json({ error: 'Missing callId' }, 400)
      }

      // Get existing tool call
      const [existingToolCall] = await db
        .select()
        .from(toolCalls)
        .where(eq(toolCalls.id, callId))
        .limit(1)

      if (!existingToolCall) {
        return c.json({ error: 'Tool call not found' }, 404)
      }

      // Verify the tool call belongs to this worker
      if (existingToolCall.worker_id !== workerId) {
        return c.json({ error: 'Tool call not assigned to this worker' }, 403)
      }

      // Update tool call with result
      const now = new Date().toISOString()
      await db
        .update(toolCalls)
        .set({
          status: error ? 'failed' : 'completed',
          result: result ?? null,
          error: error ?? null,
          completed_at: now,
        })
        .where(eq(toolCalls.id, callId))

      // CRITICAL: Notify agent loop via handleWorkerResult
      // This resolves the pending promise in executeOnWorker
      const resultEvent: ToolResultEvent = {
        type: 'tool.result',
        callId,
        result,
        error,
      }
      handleWorkerResult(resultEvent)

      // Notify clients subscribed to the thread
      const threadId = existingToolCall.thread_id
      const { getClientsForThread } = await import('../registry/clients')
      const subscribedClients = await getClientsForThread(threadId)

      for (const clientId of subscribedClients) {
        streams.publish('client', clientId, {
          type: 'tool.result',
          callId,
          result,
          error,
        })
      }

      return c.json({ success: true })
    } catch (error) {
      console.error('[workers.submit-result] Error:', error)
      return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
    }
  })

  return app
}
