/**
 * API Router
 *
 * Handles API routes in development using Node.js HTTP types.
 * This is used by the Vite middleware plugin.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

// Import handlers
// Note: Zero handlers (mutate, query, chat) use dynamic imports to avoid SSR issues
import { heartbeatHandler } from './workers/heartbeat'
import { pollHandler } from './workers/poll'
import { registerHandler } from './workers/register'
import { resultHandler } from './workers/result'

/**
 * Create a mock Hono-like context from Node HTTP objects
 */
function createContext(req: IncomingMessage, body: string) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const params: Record<string, string> = {}

  // Extract path parameters (simple pattern matching)
  const pathParts = url.pathname.split('/')
  // Pattern: /api/workers/:id/heartbeat -> index 3 is :id
  if (pathParts[2] === 'workers' && pathParts.length > 3) {
    params.id = pathParts[3]
  }

  return {
    req: {
      url: url.toString(),
      method: req.method,
      header: (name: string) => {
        const value = req.headers[name.toLowerCase()]
        return Array.isArray(value) ? value[0] : value
      },
      json: async () => (body ? JSON.parse(body) : {}),
      text: async () => body,
      param: (name: string) => params[name],
      raw: { headers: req.headers },
    },
    json: (data: unknown, status = 200) => ({
      status,
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
    }),
  }
}

/**
 * Read request body
 */
async function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })
}

/**
 * Send response
 */
function sendResponse(
  res: ServerResponse,
  response: { status: number; body: string; headers: Record<string, string> }
) {
  res.statusCode = response.status
  for (const [key, value] of Object.entries(response.headers)) {
    res.setHeader(key, value)
  }
  res.end(response.body)
}

/**
 * Route matcher
 */
interface Route {
  method: string
  pattern: RegExp
  handler: (
    c: ReturnType<typeof createContext>
  ) => Promise<ReturnType<ReturnType<typeof createContext>['json']>>
}

const routes: Route[] = [
  {
    method: 'POST',
    pattern: /^\/api\/workers\/register$/,
    handler: registerHandler as Route['handler'],
  },
  {
    method: 'POST',
    pattern: /^\/api\/workers\/[^/]+\/heartbeat$/,
    handler: heartbeatHandler as Route['handler'],
  },
  {
    method: 'GET',
    pattern: /^\/api\/workers\/[^/]+\/poll-tasks$/,
    handler: pollHandler as Route['handler'],
  },
  {
    method: 'POST',
    pattern: /^\/api\/workers\/[^/]+\/submit-result$/,
    handler: resultHandler as Route['handler'],
  },
  // Zero Sync routes use dynamic imports to avoid SSR issues
  {
    method: 'POST',
    pattern: /^\/api\/mutate$/,
    handler: async (c) => {
      const { mutateHandler } = await import('./mutate')
      return mutateHandler(c as any)
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/query$/,
    handler: async (c) => {
      const { queryHandler } = await import('./query')
      return queryHandler(c as any)
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/chat$/,
    handler: async (c) => {
      const { chatHandler } = await import('./chat')
      return chatHandler(c as any)
    },
  },
  // Zero-cache upstream API routes (called by zero-cache, not clients)
  {
    method: 'POST',
    pattern: /^\/api\/zero\/query$/,
    handler: async (c) => {
      const { zeroQueryHandler } = await import('./zero')
      return zeroQueryHandler(c as any)
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/zero\/mutate$/,
    handler: async (c) => {
      const { zeroMutateHandler } = await import('./zero')
      return zeroMutateHandler(c as any)
    },
  },
]

/**
 * Handle API request
 * Returns true if handled, false to pass to next middleware
 */
export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const method = req.method || 'GET'

  // Find matching route
  const route = routes.find((r) => r.method === method && r.pattern.test(url.pathname))

  if (!route) {
    return false
  }

  try {
    const body = await readBody(req)
    const context = createContext(req, body)
    const response = await route.handler(context)
    sendResponse(res, response)
    return true
  } catch (error) {
    console.error('[api-router] Error handling request:', error)
    sendResponse(res, {
      status: 500,
      body: JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      headers: { 'Content-Type': 'application/json' },
    })
    return true
  }
}
