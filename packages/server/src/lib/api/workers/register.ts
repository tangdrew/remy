/**
 * Worker Registration API Endpoint
 *
 * POST /api/workers/register
 *
 * Handles worker registration and capability updates.
 * Part of Zero Sync migration Phase 4 - Worker HTTP API.
 *
 * @see docs/zero-sync-migration.md Section 7 & 9
 */

import { createHash } from 'crypto'
import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { createDrizzleDatabase } from '../../../db/drizzle-client'
import { workers } from '../../../db/drizzle-schema'

/**
 * Hash a secret using SHA-256 (Node.js compatible)
 */
function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}

export interface WorkerRegisterBody {
  workerId: string
  tools?: string[]
  capabilities?: string[]
  platform?: {
    os?: string
    arch?: string
    runtime?: string
  }
  secretHash?: string
}

/**
 * Hash a plaintext secret for storage
 */
function hashWorkerSecret(secret: string): string {
  return hashSecret(secret)
}

/**
 * Register or update a worker
 *
 * Accepts worker ID, tools, capabilities, and platform info.
 * Secret can be provided in Authorization header or body.
 */
export async function registerHandler(c: Context) {
  try {
    const body = (await c.req.json()) as WorkerRegisterBody
    const { workerId, tools, capabilities, platform } = body

    if (!workerId) {
      return c.json({ error: 'Missing workerId' }, 400)
    }

    // Extract secret from Authorization header or use provided hash
    const authHeader = c.req.header('Authorization')
    let secretHash: string

    if (authHeader) {
      // Extract secret from Authorization header (format: "Bearer worker:id:secret")
      const cleanToken = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader
      const parts = cleanToken.split(':')
      if (parts.length === 3 && parts[2]) {
        const secret = parts[2]
        secretHash = hashWorkerSecret(secret)
      } else {
        return c.json({ error: 'Invalid Authorization header format' }, 401)
      }
    } else if (body.secretHash) {
      // Use provided hash (for backward compatibility)
      secretHash = body.secretHash
    } else {
      return c.json({ error: 'Missing authentication credentials' }, 401)
    }

    // Upsert worker in database
    const db = createDrizzleDatabase()
    const now = new Date().toISOString()

    const [worker] = await db
      .insert(workers)
      .values({
        id: workerId,
        name: workerId, // Use ID as name by default
        secret_hash: secretHash,
        tools: tools ? (tools as unknown as Record<string, unknown>) : [],
        capabilities: capabilities ? (capabilities as unknown as Record<string, unknown>) : [],
        platform: platform ? (platform as unknown as Record<string, unknown>) : null,
        status: 'online',
        last_heartbeat: now,
        created_at: now,
      })
      .onConflictDoUpdate({
        target: workers.id,
        set: {
          tools: tools ? (tools as unknown as Record<string, unknown>) : [],
          capabilities: capabilities ? (capabilities as unknown as Record<string, unknown>) : [],
          platform: platform ? (platform as unknown as Record<string, unknown>) : null,
          status: 'online',
          last_heartbeat: now,
        },
      })
      .returning()

    console.log(`[workers.register] Worker registered: ${workerId}`)

    return c.json({ success: true, worker })
  } catch (error) {
    console.error('[workers.register] Error:', error)
    return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500)
  }
}
