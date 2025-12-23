/**
 * Embedded Durable Streams Server for Development
 *
 * A minimal in-memory implementation of the Durable Streams protocol
 * for local development. NOT for production use.
 *
 * Implements:
 * - PUT /v1/stream/:path - Create stream
 * - POST /v1/stream/:path - Append to stream
 * - GET /v1/stream/:path - Read from stream (catch-up and SSE)
 * - HEAD /v1/stream/:path - Get stream metadata
 * - DELETE /v1/stream/:path - Delete stream
 */

import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { streamSSE } from 'hono/streaming'

interface StreamMessage {
  offset: string
  data: unknown
  timestamp: number
}

interface Stream {
  contentType: string
  messages: StreamMessage[]
  currentOffset: string
  waiters: Array<{
    resolve: (messages: StreamMessage[]) => void
    offset: string
  }>
}

/**
 * In-memory stream store
 */
class StreamStore {
  private streams = new Map<string, Stream>()
  private offsetCounter = 0

  private generateOffset(): string {
    return `${Date.now()}_${this.offsetCounter++}`
  }

  create(path: string, contentType: string): Stream {
    const existing = this.streams.get(path)
    if (existing) {
      return existing
    }

    const stream: Stream = {
      contentType,
      messages: [],
      currentOffset: '-1',
      waiters: [],
    }
    this.streams.set(path, stream)
    return stream
  }

  get(path: string): Stream | undefined {
    return this.streams.get(path)
  }

  has(path: string): boolean {
    return this.streams.has(path)
  }

  delete(path: string): boolean {
    return this.streams.delete(path)
  }

  append(path: string, data: unknown): StreamMessage {
    let stream = this.streams.get(path)
    if (!stream) {
      // Auto-create stream on first append
      stream = this.create(path, 'application/json')
    }

    const offset = this.generateOffset()
    const message: StreamMessage = {
      offset,
      data,
      timestamp: Date.now(),
    }

    stream.messages.push(message)
    stream.currentOffset = offset

    // Notify waiters
    const currentStream = stream
    const waitersToNotify = currentStream.waiters.filter(
      (w) => w.offset < offset || w.offset === '-1'
    )
    currentStream.waiters = currentStream.waiters.filter(
      (w) => w.offset >= offset && w.offset !== '-1'
    )

    for (const waiter of waitersToNotify) {
      const newMessages = stream.messages.filter(
        (m) => m.offset > waiter.offset || waiter.offset === '-1'
      )
      waiter.resolve(newMessages)
    }

    return message
  }

  read(path: string, fromOffset?: string): { messages: StreamMessage[]; upToDate: boolean } {
    const stream = this.streams.get(path)
    if (!stream) {
      return { messages: [], upToDate: true }
    }

    if (!fromOffset || fromOffset === '-1') {
      return { messages: [...stream.messages], upToDate: true }
    }

    const messages = stream.messages.filter((m) => m.offset > fromOffset)
    return { messages, upToDate: true }
  }

  waitForMessages(path: string, fromOffset: string, timeoutMs: number): Promise<StreamMessage[]> {
    return new Promise((resolve) => {
      const stream = this.streams.get(path)
      if (!stream) {
        resolve([])
        return
      }

      // Check if there are already new messages
      const existing = stream.messages.filter((m) => m.offset > fromOffset)
      if (existing.length > 0) {
        resolve(existing)
        return
      }

      // Wait for new messages
      const waiter = { resolve, offset: fromOffset }
      stream.waiters.push(waiter)

      // Timeout
      setTimeout(() => {
        const idx = stream.waiters.indexOf(waiter)
        if (idx !== -1) {
          stream.waiters.splice(idx, 1)
          resolve([])
        }
      }, timeoutMs)
    })
  }

  clear(): void {
    this.streams.clear()
    this.offsetCounter = 0
  }
}

export interface DevDurableStreamsServerOptions {
  port?: number
  host?: string
}

export interface DevDurableStreamsServer {
  url: string
  port: number
  stop: () => Promise<void>
}

/**
 * Create and start an embedded Durable Streams server for development
 */
export async function createDevDurableStreamsServer(
  options: DevDurableStreamsServerOptions = {}
): Promise<DevDurableStreamsServer> {
  const port = options.port ?? 4437
  const host = options.host ?? 'localhost'

  const store = new StreamStore()
  const app = new Hono()

  // CORS for browser testing
  app.use('*', cors())

  // Health check
  app.get('/health', (c) => c.json({ ok: true }))

  // Create stream
  app.put('/v1/stream/*', async (c) => {
    const path = c.req.path.replace('/v1/stream', '')
    const contentType = c.req.header('Content-Type') || 'application/octet-stream'

    const stream = store.create(path, contentType)

    // Handle initial data if present
    const body = await c.req.text()
    if (body) {
      try {
        const data = JSON.parse(body)
        if (Array.isArray(data)) {
          for (const item of data) {
            store.append(path, item)
          }
        } else {
          store.append(path, data)
        }
      } catch {
        // Not JSON, store as-is
        store.append(path, body)
      }
    }

    c.header('Stream-Next-Offset', stream.currentOffset)
    c.header('Content-Type', contentType)
    return c.body(null, 201)
  })

  // Append to stream
  app.post('/v1/stream/*', async (c) => {
    const path = c.req.path.replace('/v1/stream', '')
    const contentType = c.req.header('Content-Type')

    if (!contentType) {
      return c.text('Content-Type header is required', 400)
    }

    const body = await c.req.text()
    if (!body) {
      return c.text('Empty body', 400)
    }

    try {
      let data: unknown
      if (contentType.includes('application/json')) {
        data = JSON.parse(body)
        // Flatten arrays (Protocol Section 7.1)
        if (Array.isArray(data)) {
          if (data.length === 0) {
            return c.text('Empty arrays are not allowed', 400)
          }
          // Append each item separately
          let lastMessage: StreamMessage | undefined
          for (const item of data) {
            lastMessage = store.append(path, item)
          }
          c.header('Stream-Next-Offset', lastMessage?.offset ?? '-1')
          return c.body(null, 200)
        }
      } else {
        data = body
      }

      const message = store.append(path, data)
      c.header('Stream-Next-Offset', message.offset)
      return c.body(null, 200)
    } catch {
      return c.text('Invalid JSON', 400)
    }
  })

  // Read from stream
  app.get('/v1/stream/*', async (c) => {
    const path = c.req.path.replace('/v1/stream', '')
    const offset = c.req.query('offset')
    const live = c.req.query('live')

    const stream = store.get(path)
    if (!stream) {
      return c.text('Stream not found', 404)
    }

    // SSE mode
    if (live === 'sse') {
      return streamSSE(c, async (sseStream) => {
        let currentOffset = offset || '-1'

        const sendMessages = async (messages: StreamMessage[]) => {
          for (const msg of messages) {
            // Send data event
            await sseStream.writeSSE({
              event: 'data',
              data: JSON.stringify(msg.data),
            })
            currentOffset = msg.offset
          }

          // Send control event
          await sseStream.writeSSE({
            event: 'control',
            data: JSON.stringify({
              streamNextOffset: currentOffset,
              upToDate: true,
            }),
          })
        }

        // Send initial data
        const { messages } = store.read(path, currentOffset)
        if (messages.length > 0) {
          await sendMessages(messages)
        } else {
          // Send initial control event
          await sseStream.writeSSE({
            event: 'control',
            data: JSON.stringify({
              streamNextOffset: stream.currentOffset,
              upToDate: true,
            }),
          })
        }

        // Keep connection open and wait for new messages
        while (true) {
          const newMessages = await store.waitForMessages(path, currentOffset, 30000)
          if (newMessages.length > 0) {
            await sendMessages(newMessages)
          } else {
            // Keep-alive
            await sseStream.writeSSE({
              event: 'control',
              data: JSON.stringify({
                streamNextOffset: currentOffset,
                upToDate: true,
              }),
            })
          }
        }
      })
    }

    // Long-poll mode
    if (live === 'long-poll') {
      let { messages } = store.read(path, offset)

      if (messages.length === 0 && offset) {
        // Wait for new messages
        messages = await store.waitForMessages(path, offset, 30000)
        if (messages.length === 0) {
          c.header('Stream-Next-Offset', offset)
          c.header('Stream-Up-To-Date', 'true')
          return c.body(null, 204)
        }
      }

      const lastOffset = messages[messages.length - 1]?.offset ?? stream.currentOffset
      c.header('Stream-Next-Offset', lastOffset)
      c.header('Stream-Up-To-Date', 'true')
      c.header('Content-Type', stream.contentType)

      if (stream.contentType.includes('application/json')) {
        return c.json(messages.map((m) => m.data))
      }
      return c.body(messages.map((m) => String(m.data)).join(''))
    }

    // Catch-up mode (default)
    const { messages } = store.read(path, offset)
    const lastOffset = messages[messages.length - 1]?.offset ?? stream.currentOffset

    c.header('Stream-Next-Offset', lastOffset)
    c.header('Stream-Up-To-Date', 'true')
    c.header('Content-Type', stream.contentType)

    if (stream.contentType.includes('application/json')) {
      return c.json(messages.map((m) => m.data))
    }
    return c.body(messages.map((m) => String(m.data)).join(''))
  })

  // Stream metadata (HEAD requests are handled automatically by Hono for GET routes)
  // But we also explicitly handle it for completeness
  app.on('HEAD', '/v1/stream/*', (c) => {
    const path = c.req.path.replace('/v1/stream', '')
    const stream = store.get(path)

    if (!stream) {
      return c.body(null, 404)
    }

    c.header('Stream-Next-Offset', stream.currentOffset)
    c.header('Content-Type', stream.contentType)
    return c.body(null, 200)
  })

  // Delete stream
  app.delete('/v1/stream/*', (c) => {
    const path = c.req.path.replace('/v1/stream', '')

    if (!store.has(path)) {
      return c.text('Stream not found', 404)
    }

    store.delete(path)
    return c.body(null, 204)
  })

  // Start server
  const server = Bun.serve({
    hostname: host,
    port,
    fetch: app.fetch,
  })

  const url = `http://${host}:${port}`

  return {
    url,
    port: server.port ?? port,
    stop: async () => {
      server.stop()
    },
  }
}
