/**
 * Zero Upstream API Endpoints
 *
 * These endpoints are called BY zero-cache (not by clients directly).
 * zero-cache forwards authenticated queries and mutations from web clients to these endpoints.
 *
 * Architecture:
 *   Web Client -> zero-cache (WebSocket) -> Server API (these endpoints) -> Postgres
 *
 * @see https://zero.rocicorp.dev/docs/queries
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import { handleQueryRequest, handleMutateRequest } from '@rocicorp/zero/server'
import { zeroDrizzle } from '@rocicorp/zero/server/adapters/drizzle'
import { mustGetQuery, mustGetMutator } from '@rocicorp/zero'
import { queries, type ZeroContext } from '@remy/hub/db/zero-queries'
import { schema } from '@remy/hub/db/zero-schema.generated'
import { mutators } from '@remy/hub/db/zero-mutators'
import { createDrizzleDatabase } from '../../db/drizzle-client'

// Create ZQL database adapter for server-side mutations
let zqlDb: ReturnType<typeof zeroDrizzle> | null = null

function getZqlDb() {
  if (!zqlDb) {
    const drizzleDb = createDrizzleDatabase()
    zqlDb = zeroDrizzle(schema, drizzleDb)
  }
  return zqlDb
}

/**
 * Get the user context from the request.
 * Currently returns a default context since we don't have auth yet.
 */
function getContext(c: any): ZeroContext {
  return {
    userID: 'web-client',
  }
}

// Context type for our handlers
interface HandlerContext {
  req: {
    url: string
    method: string | undefined
    header: (name: string) => string | undefined
    json: () => Promise<any>
    text: () => Promise<string>
    raw: { headers: Record<string, string | string[] | undefined> }
  }
  json: (
    data: unknown,
    status?: number
  ) => { status: number; body: string; headers: Record<string, string> }
}

/**
 * POST /api/zero/query
 *
 * Handles query requests from zero-cache.
 * zero-cache calls this when clients execute named queries.
 */
export async function zeroQueryHandler(c: HandlerContext) {
  try {
    const bodyText = await c.req.text()
    console.log(`[zero.query] Received transform request: ${bodyText.substring(0, 500)}`)

    // Create a new Request object for Zero's handler
    const request = new Request(c.req.url, {
      method: c.req.method,
      headers: c.req.raw.headers as HeadersInit,
      body: bodyText,
    })

    const ctx = getContext(c)

    // Use Zero's handleQueryRequest to process the query
    const response = await handleQueryRequest(
      (name: string, args) => {
        const query = mustGetQuery(queries, name)
        return query.fn({ args, ctx })
      },
      schema,
      request
    )

    console.log(`[zero.query] Transform response:`, JSON.stringify(response).substring(0, 500))

    return c.json(response)
  } catch (error) {
    console.error('[zero.query] Error handling query request:', error)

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
 */
export async function zeroMutateHandler(c: HandlerContext) {
  try {
    const body = await c.req.json()
    const ctx = getContext(c)

    console.log('[zero.mutate] Received mutation request:', {
      clientGroupID: body.clientGroupID,
      mutationCount: body.mutations?.length ?? 0,
      userID: ctx.userID,
    })

    const zql = getZqlDb()

    // Extract query string params from URL
    const url = new URL(c.req.url)
    const queryParams: Record<string, string> = {}
    url.searchParams.forEach((value, key) => {
      queryParams[key] = value
    })

    // Use Zero's handleMutateRequest to process mutations
    const response = await handleMutateRequest(
      zql,
      async (transact, mutation) => {
        // Convert pipe separator to dot separator for mutator lookup
        const mutatorName = mutation.name.replace(/\|/g, '.')

        console.log('[zero.mutate] Processing mutation:', {
          type: mutation.type,
          name: mutation.name,
          mutatorName,
          id: mutation.id,
          clientID: mutation.clientID,
        })

        return transact(async (tx, _name, _args) => {
          const mutator = mustGetMutator(mutators, mutatorName)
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
