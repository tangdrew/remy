/**
 * Zero Query API Handler
 *
 * Handles query requests from zero-cache.
 * zero-cache forwards authenticated queries from web clients to this endpoint.
 *
 * Architecture:
 *   Web Client → zero-cache (WebSocket) → This Endpoint → Postgres
 *
 * This endpoint:
 * 1. Receives the query name and arguments from zero-cache
 * 2. Looks up the query in the query registry
 * 3. Executes it with the user's context (for permission filtering)
 * 4. Returns the ZQL AST for zero-cache to execute
 *
 * @see https://zero.rocicorp.dev/docs/queries
 */

import { handleQueryRequest } from '@rocicorp/zero/server'
import { mustGetQuery } from '@rocicorp/zero'
import type { Context } from 'hono'
import { queries, type ZeroContext } from '@remy/hub/db/zero-queries'
import { builder } from '../../db/zero-schema.generated'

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
 * POST /api/query
 *
 * Handles query transformation requests from zero-cache.
 */
export async function queryHandler(c: Context) {
  try {
    // Log incoming request for debugging
    const bodyText = await c.req.text()
    console.log(`[query] Received transform request: ${bodyText.substring(0, 500)}`)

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
        console.log(`[query] Looking up query: ${name}`, args)
        // Look up the query in our registry
        const query = mustGetQuery(queries, name)
        // Execute the query function with args and context
        return query.fn({ args, ctx })
      },
      builder,
      request
    )

    // Log the response for debugging
    console.log(`[query] Transform response:`, JSON.stringify(response).substring(0, 500))

    // Return the response from handleQueryRequest
    return c.json(response)
  } catch (error) {
    console.error('[query] Error handling query request:', error)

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
