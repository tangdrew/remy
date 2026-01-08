/**
 * Zero Sync API Endpoints
 *
 * These endpoints are called BY zero-cache (not by clients directly).
 * zero-cache forwards authenticated queries and mutations from web clients to these endpoints.
 *
 * Architecture:
 *   Web Client → zero-cache (WebSocket) → Hub API (these endpoints) → Postgres
 *
 * @see https://zero.rocicorp.dev/docs/queries
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import type { Context } from 'hono'
import { handleQueryRequest } from '@rocicorp/zero/server'
import { mustGetQuery } from '@rocicorp/zero'
import { queries, type ZeroContext } from '../db/zero-queries'
import { schema } from '../db/zero-schema.generated'

/**
 * Get the user context from the request.
 * Currently returns a default context since we don't have auth yet.
 * When auth is added, this will extract user info from cookies/headers.
 */
function getContext(c: Context): ZeroContext {
  // TODO: Extract user context from forwarded cookies/headers
  // For now, return a default context for all users
  // const userId = c.req.header('X-User-ID') || 'anonymous'
  // const sessionCookie = c.req.header('Cookie')

  return {
    userID: 'web-client', // Default user until we add auth
  }
}

/**
 * POST /api/zero/query
 *
 * Handles query requests from zero-cache.
 * zero-cache calls this when clients execute named queries.
 *
 * This endpoint:
 * 1. Receives the query name and arguments from zero-cache
 * 2. Looks up the query in our query registry
 * 3. Executes it with the user's context (for permission filtering)
 * 4. Returns the ZQL AST for zero-cache to execute
 */
export async function zeroQueryHandler(c: Context) {
  try {
    // Log incoming request for debugging
    const bodyText = await c.req.text()
    console.log(`[zero.query] Received transform request: ${bodyText.substring(0, 500)}`)

    // Create a new request with the body we consumed
    const request = new Request(c.req.url, {
      method: c.req.method,
      headers: c.req.raw.headers,
      body: bodyText,
    })

    // Get user context for permission filtering
    const ctx = getContext(c)

    // Use Zero's handleQueryRequest to process the query
    // This handles the Zero protocol and returns the appropriate response
    const response = await handleQueryRequest(
      // Transform function: looks up query by name and executes with context
      (name: string, args) => {
        // Look up the query in our registry
        const query = mustGetQuery(queries, name)
        // Execute the query function with args and context
        return query.fn({ args, ctx })
      },
      schema,
      request
    )

    // Log the response for debugging
    console.log(`[zero.query] Transform response:`, JSON.stringify(response).substring(0, 500))

    // Return the response from handleQueryRequest
    return c.json(response)
  } catch (error) {
    console.error('[zero.query] Error handling query request:', error)

    // Return error in Zero's expected format
    return c.json(
      [
        'transformFailed',
        {
          kind: 'TransformFailed',
          origin: 'server',
          reason: 'internal',
          message: error instanceof Error ? error.message : 'Unknown error',
          queryIDs: [],
        },
      ],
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
 * For now, we don't have custom mutators defined - mutations go directly
 * through zero-cache to Postgres via logical replication.
 *
 * When we add custom mutators, this endpoint will:
 * 1. Receive the mutation name and arguments
 * 2. Validate permissions
 * 3. Execute business logic
 * 4. Return the result
 */
export async function zeroMutateHandler(c: Context) {
  try {
    // Get the mutation from zero-cache
    const body = await c.req.json()

    // Get user context for permission checking
    const ctx = getContext(c)

    // TODO: Implement custom mutators when needed
    // For now, zero-cache handles mutations directly via Postgres replication
    // This endpoint is here for future permission checks and business logic

    console.log('[zero.mutate] Received mutation request:', {
      mutationCount: Array.isArray(body) ? body.length : 1,
      userID: ctx.userID,
    })

    // Return success - zero-cache handles the actual mutation via Postgres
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
