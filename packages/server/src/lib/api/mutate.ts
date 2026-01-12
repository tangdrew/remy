/**
 * Zero Mutate API Handler
 *
 * Handles mutation requests from zero-cache.
 * zero-cache forwards authenticated mutations from web clients to this endpoint.
 *
 * Architecture:
 *   Web Client → zero-cache (WebSocket) → This Endpoint → Postgres
 *
 * This endpoint uses Zero's handleMutateRequest with zeroDrizzle adapter
 * so the same mutator code runs on both client and server.
 *
 * The mutator name comes in with pipe separator (e.g., "thread|create")
 * which is converted to dot separator for lookup (e.g., "thread.create").
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import { handleMutateRequest } from '@rocicorp/zero/server'
import { mustGetMutator } from '@rocicorp/zero'
import { zeroDrizzle } from '@rocicorp/zero/server/adapters/drizzle'
import type { Context } from 'hono'
import { createDrizzleDatabase } from '../../db/drizzle-client'
import { mutators } from '../../db/mutators'
import { builder } from '../../db/zero-schema.generated'

/**
 * User context for mutations
 */
export interface ZeroContext {
  userID: string
}

// Create ZQL database adapter for server-side mutations
// This allows the same mutator code to run on both client and server
let zqlDb: ReturnType<typeof zeroDrizzle> | null = null

function getZqlDb() {
  if (!zqlDb) {
    const drizzleDb = createDrizzleDatabase()
    zqlDb = zeroDrizzle(builder, drizzleDb)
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
 * POST /api/mutate
 *
 * Handles mutation requests from zero-cache.
 */
export async function mutateHandler(c: Context) {
  try {
    // Get the push body from zero-cache
    const body = await c.req.json()

    // Get user context for permission checking
    const ctx = getContext(c)

    console.log('[mutate] Received mutation request:', {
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
        // e.g., "thread|create" -> "thread.create"
        const mutatorName = mutation.name.replace(/\|/g, '.')

        console.log('[mutate] Processing mutation:', {
          type: mutation.type,
          name: mutation.name,
          mutatorName,
          id: mutation.id,
          clientID: mutation.clientID,
        })

        // Execute the mutation in a transaction
        return transact(async (tx, _name, _args) => {
          console.log('[mutate] In transact callback:', {
            hasTx: !!tx,
            txType: typeof tx,
            txKeys: tx ? Object.keys(tx) : [],
            hasMutate: tx && 'mutate' in tx,
            mutationArgs: mutation.args,
          })

          // Look up the mutator in our registry
          const mutator = mustGetMutator(mutators, mutatorName)
          console.log('[mutate] Found mutator:', {
            mutatorName,
            hasFn: !!mutator?.fn,
          })

          // Execute the mutator with the transaction and args
          const args = mutation.args?.[0]
          console.log('[mutate] Executing mutator with args:', args)

          try {
            await mutator.fn({
              tx,
              ctx,
              args,
            })
            console.log('[mutate] Mutator executed successfully')
          } catch (err) {
            console.error('[mutate] Mutator execution error:', err)
            throw err
          }
        })
      },
      queryParams,
      body
    )

    console.log('[mutate] Mutation response:', response)

    return c.json(response)
  } catch (error) {
    console.error('[mutate] Error handling mutation request:', error)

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
