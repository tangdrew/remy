/**
 * Zero Sync API Endpoints
 *
 * These endpoints are called BY zero-cache (not by clients directly).
 * zero-cache forwards authenticated queries and mutations from web clients to these endpoints.
 *
 * Architecture:
 *   Web Client → zero-cache (WebSocket) → Hub API (these endpoints) → Postgres
 *
 * See: docs/zero-sync-migration.md for full context
 */

import type { Context } from 'hono'
import { createDrizzleDatabase } from '../db'

/**
 * POST /api/zero/query
 *
 * Handles query requests from zero-cache.
 * zero-cache calls this when clients execute ZQL queries.
 *
 * For now, this is a pass-through that lets zero-cache query Postgres directly.
 * In the future, we can add:
 * - Permission filtering (only return data the user can see)
 * - Query logging
 * - Rate limiting
 */
export async function zeroQueryHandler(c: Context) {
  try {
    // Get the query from zero-cache
    const body = await c.req.json()

    // TODO: Authentication - extract user context from forwarded cookies/headers
    // const userId = c.req.header('X-User-ID')
    // const ctx = { userId }

    // For Phase 2, we're just setting up the endpoint
    // Zero Cache will handle the actual query execution against its replica
    // This endpoint is primarily for authorization checks in the future

    // Return success - zero-cache handles the actual query
    return c.json({ success: true, data: null })
  } catch (error) {
    console.error('[zero.query] Error handling query request:', error)
    return c.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    )
  }
}

/**
 * POST /api/zero/mutate
 *
 * Handles mutation requests from zero-cache.
 * zero-cache calls this when clients execute mutations (create/update/delete).
 *
 * Mutations are executed against Postgres and replicated back to zero-cache.
 *
 * For now, this is a pass-through. In the future, we can add:
 * - Permission checks (can user modify this data?)
 * - Validation
 * - Business logic hooks
 */
export async function zeroMutateHandler(c: Context) {
  try {
    // Get the mutation from zero-cache
    const body = await c.req.json()

    // TODO: Authentication - extract user context
    // const userId = c.req.header('X-User-ID')

    // For Phase 2, we're just setting up the endpoint
    // The actual mutations will be handled through zero-cache's replication
    // This endpoint is primarily for authorization checks in the future

    // Create DB connection for mutations
    const db = createDrizzleDatabase()

    // TODO: Execute mutation with proper authorization
    // For now, return success
    return c.json({ success: true })
  } catch (error) {
    console.error('[zero.mutate] Error handling mutation request:', error)
    return c.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    )
  }
}
