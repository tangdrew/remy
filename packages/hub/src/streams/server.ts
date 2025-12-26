/**
 * Durable Streams server integration for the hub.
 *
 * Provides a simple wrapper around @durable-streams/server's DurableStreamTestServer
 * to start and manage the stream server for real-time state sync.
 */

import { DurableStreamTestServer, FileBackedStreamStore } from '@durable-streams/server'

export interface StreamServerOptions {
  /** Port to listen on (default: 4437) */
  port?: number
  /** Host to bind to (default: '127.0.0.1') */
  host?: string
  /** Directory for stream data storage */
  dataDir: string
  /** Enable CORS (default: true) */
  cors?: boolean
}

export interface StreamServer {
  /** Base URL of the server (e.g., http://127.0.0.1:4437) */
  readonly baseUrl: string
  /** Port the server is listening on */
  readonly port: number
  /** Stop the server */
  stop(): Promise<void>
}

/**
 * Start a Durable Streams server instance.
 *
 * Uses file-backed storage for persistence and includes registry hooks
 * for tracking stream lifecycle events.
 *
 * @param options - Server configuration options
 * @returns Promise that resolves to a StreamServer instance
 *
 * @example
 * ```typescript
 * const server = await startStreamServer({
 *   port: 4437,
 *   dataDir: './data/streams',
 * });
 * console.log(`Server running at ${server.baseUrl}`);
 *
 * // Later...
 * await server.stop();
 * ```
 */
export async function startStreamServer(options: StreamServerOptions): Promise<StreamServer> {
  const { port = 4437, host = '127.0.0.1', dataDir, cors = true } = options

  // Create file-backed storage for persistence
  const store = new FileBackedStreamStore({
    dataDir,
  })

  // Create the server instance
  const server = new DurableStreamTestServer({
    port,
    host,
    store,
    cors,
  })

  // Start the server
  await server.start()

  console.log(`[streams] Durable Streams server listening on ${server.url}`)

  // Extract port from URL
  const url = new URL(server.url)
  const actualPort = Number.parseInt(url.port, 10)

  // Return a simplified interface
  return {
    baseUrl: server.url,
    port: actualPort,
    stop: () => server.stop(),
  }
}
