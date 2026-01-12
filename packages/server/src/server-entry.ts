/**
 * Custom Server Entry
 *
 * Handles both TanStack Start routes and custom API routes.
 * API routes are handled by Hono middleware before TanStack Start.
 */

import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { Hono } from 'hono'

// Import API handlers
import { chatHandler } from './lib/api/chat'
import { mutateHandler } from './lib/api/mutate'
import { queryHandler } from './lib/api/query'
import { heartbeatHandler } from './lib/api/workers/heartbeat'
import { pollHandler } from './lib/api/workers/poll'
import { registerHandler } from './lib/api/workers/register'
import { resultHandler } from './lib/api/workers/result'

// Create Hono app for API routes
const api = new Hono()

// Worker API routes
api.post('/api/workers/register', registerHandler)
api.post('/api/workers/:id/heartbeat', heartbeatHandler)
api.get('/api/workers/:id/poll-tasks', pollHandler)
api.post('/api/workers/:id/submit-result', resultHandler)

// Zero Sync API routes
api.post('/api/mutate', mutateHandler)
api.post('/api/query', queryHandler)

// Chat API route
api.post('/api/chat', chatHandler)

// TanStack Start handler for UI routes
const startHandler = createStartHandler(defaultStreamHandler)

// Combined fetch handler
async function fetch(request: Request): Promise<Response> {
  const url = new URL(request.url)

  // Handle API routes with Hono
  if (url.pathname.startsWith('/api/')) {
    const response = await api.fetch(request)
    return response
  }

  // Handle UI routes with TanStack Start
  return startHandler(request)
}

export default { fetch }
