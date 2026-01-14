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
import { handleQueryRequest, handleMutateRequest } from '@rocicorp/zero/server'
import { zeroDrizzle } from '@rocicorp/zero/server/adapters/drizzle'
import { mustGetQuery, mustGetMutator } from '@rocicorp/zero'
import { queries, type ZeroContext } from '../db/zero-queries'
import { schema } from '../db/zero-schema.generated'
import { mutators } from '../db/zero-mutators'
import { getDb } from '../db'

// Create ZQL database adapter for server-side mutations
// This allows the same mutator code to run on both client and server
let zqlDb: ReturnType<typeof zeroDrizzle> | null = null

function getZqlDb() {
  if (!zqlDb) {
    const drizzleDb = getDb()
    zqlDb = zeroDrizzle(schema, drizzleDb)
  }
  return zqlDb
}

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
 * zero-cache calls this when clients execute custom mutations.
 *
 * This endpoint uses Zero's handleMutateRequest with zeroDrizzle adapter
 * so the same mutator code runs on both client and server.
 *
 * The mutator name comes in with pipe separator (e.g., "messages|send")
 * which is converted to dot separator for lookup (e.g., "messages.send").
 */
export async function zeroMutateHandler(c: Context) {
  try {
    // Get the push body from zero-cache
    const body = await c.req.json()

    // Get user context for permission checking
    const ctx = getContext(c)

    console.log('[zero.mutate] Received mutation request:', {
      clientGroupID: body.clientGroupID,
      mutationCount: body.mutations?.length ?? 0,
      userID: ctx.userID,
    })

    // Get the ZQL database adapter
    const zql = getZqlDb()

    // Extract query string params from URL
    const url = new URL(c.req.url)
    const queryParams: Record<string, string> = {}
    url.searchParams.forEach((value, key) => {
      queryParams[key] = value
    })

    // Use Zero's handleMutateRequest to process mutations
    // Pass queryParams and body directly (not Request) since we've consumed the body
    const response = await handleMutateRequest(
      zql,
      async (transact, mutation) => {
        // Convert pipe separator to dot separator for mutator lookup
        // e.g., "messages|send" -> "messages.send"
        const mutatorName = mutation.name.replace(/\|/g, '.')

        console.log('[zero.mutate] Processing mutation:', {
          type: mutation.type,
          name: mutation.name,
          mutatorName,
          id: mutation.id,
          clientID: mutation.clientID,
          availableMutators: Object.keys(mutators),
          threadsKeys: mutators.threads ? Object.keys(mutators.threads) : 'threads not found',
        })

        // Execute the mutation in a transaction
        return transact(async (tx, _name, _args) => {
          console.log('[zero.mutate] In transact callback:', {
            hasTx: !!tx,
            txType: typeof tx,
            txKeys: tx ? Object.keys(tx) : [],
            hasMutate: tx && 'mutate' in tx,
            mutationArgs: mutation.args,
          })

          // Look up the mutator in our registry
          const mutator = mustGetMutator(mutators, mutatorName)
          console.log('[zero.mutate] Found mutator:', {
            mutatorName,
            hasFn: !!mutator?.fn,
          })

          // Execute the mutator with the transaction and args
          const args = mutation.args?.[0]
          console.log('[zero.mutate] Executing mutator with args:', args)

          try {
            await mutator.fn({
              tx,
              ctx,
              args,
            })
            console.log('[zero.mutate] Mutator executed successfully')
          } catch (err) {
            console.error('[zero.mutate] Mutator execution error:', err)
            throw err
          }
        })
      },
      queryParams,
      body
    )

    console.log('[zero.mutate] Mutation response:', response)

    return c.json(response)
  } catch (error) {
    console.error('[zero.mutate] Error handling mutation request:', error)

    // Return error in Zero's PushFailed format
    return c.json(
      {
        kind: 'PushFailed',
        origin: 'server',
        reason: 'internal',
        message: error instanceof Error ? error.message : 'Unknown error',
        mutationIDs: [],
      },
      500
    )
  }
}
