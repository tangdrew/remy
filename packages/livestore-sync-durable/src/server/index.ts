/**
 * Server-side exports for LiveStore sync
 *
 * Provides the sync proxy server implementation with Durable Streams backend
 */

// Re-export shared types for server use
export * from '../codec.ts'
export * from '../protocol.ts'
export * from '../types.ts'

// Export server components
export { Sequencer } from './sequencer.ts'
export { createSyncProxy, type SyncProxyConfig } from './server.ts'
export { Store, type StoreConfig } from './store.ts'

/**
 * Factory function to create a complete sync proxy server
 *
 * @example
 * ```typescript
 * import { createSyncProxyServer } from '@remy/livestore-sync-durable/server'
 *
 * const server = createSyncProxyServer({
 *   endpoint: 'https://streams.example.com',
 *   token: process.env.DS_TOKEN,
 *   port: 3000,
 * })
 *
 * server.listen(3000)
 * ```
 */
export function createSyncProxyServer(config: {
  /** Durable Streams endpoint */
  endpoint: string
  /** Durable Streams token */
  token: string
  /** Port to listen on (optional, for Bun.serve) */
  port?: number
  /** Enable CORS (default: true) */
  cors?: boolean
}) {
  const { Sequencer } = require('./sequencer.ts')
  const { Store } = require('./store.ts')
  const { createSyncProxy } = require('./server.ts')

  const sequencer = new Sequencer()
  const store = new Store({
    endpoint: config.endpoint,
    token: config.token,
  })

  const app = createSyncProxy({
    sequencer,
    store,
    cors: config.cors,
  })

  return {
    /** Hono app instance */
    app,
    /** Sequencer instance */
    sequencer,
    /** Store instance */
    store,
    /** Start server (Bun-specific) */
    listen(port?: number) {
      const listenPort = port ?? config.port ?? 3000
      return Bun.serve({
        port: listenPort,
        fetch: app.fetch,
      })
    },
  }
}
