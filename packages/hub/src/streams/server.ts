/**
 * Durable Streams server integration for the hub.
 *
 * Provides a simple wrapper around @durable-streams/server's DurableStreamTestServer
 * to start and manage the stream server for real-time state sync.
 *
 * OFFSET VALIDATION (HTTP 410):
 * The DurableStreamTestServer handles HTTP requests internally. To add offset validation:
 * 1. Import validateOffset and getStreamManifest from './publisher'
 * 2. Add middleware/hooks to DurableStreamTestServer if available, or
 * 3. Implement custom HTTP layer that validates before proxying to stream server
 *
 * See docs/epoch-compaction-design.md section "410 Gone Implementation" for details.
 */

import { DurableStreamTestServer } from '@durable-streams/server'

export interface StreamServerOptions {
  /** Port to listen on (default: 7431) */
  port?: number
  /** Host to bind to (default: '127.0.0.1') */
  host?: string
  /** Directory for stream data storage */
  dataDir: string
  /** Enable CORS (default: true) */
  cors?: boolean
}

export interface StreamServer {
  /** Base URL of the server (e.g., http://127.0.0.1:7431) */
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
 *   port: 7431,
 *   dataDir: './data/streams',
 * });
 * console.log(`Server running at ${server.baseUrl}`);
 *
 * // Later...
 * await server.stop();
 * ```
 */
export async function startStreamServer(options: StreamServerOptions): Promise<StreamServer> {
  const { port = 7431, host = '127.0.0.1', dataDir } = options

  // Create the server instance with file-backed storage via dataDir
  const server = new DurableStreamTestServer({
    port,
    host,
    dataDir,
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
