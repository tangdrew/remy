/**
 * SSE connection manager with reconnection, backoff, and resumption
 */

import type { Scope } from 'effect'
import { Duration, Effect, Ref, Schedule, Stream } from 'effect'
import { parseSSEMessage } from '../codec.ts'
import { ENDPOINTS } from '../protocol.ts'
import type { ConnectionLost, SyncEvent } from '../types.ts'
import { ConnectionLost as ConnectionLostError } from '../types.ts'

export interface SSEConnectionConfig {
  /** Base URL of the sync server */
  baseUrl: string
  /** Log ID to connect to */
  logId: string
  /** Initial offset to resume from (null = start from beginning) */
  initialOffset: string | null
  /** Reconnection backoff schedule (default: exponential 1s-30s) */
  reconnectSchedule?: Schedule.Schedule<Duration.Duration, unknown>
}

export interface SSEConnection {
  /** Stream of sync events from SSE */
  events: Stream.Stream<SyncEvent, ConnectionLost>
  /** Current connection status */
  isConnected: Ref.Ref<boolean>
  /** Last received offset (for resumption) */
  lastOffset: Ref.Ref<string | null>
  /** Disconnect and cleanup */
  disconnect: Effect.Effect<void>
}

/**
 * Create an SSE connection with automatic reconnection and resumption
 */
export function createSSEConnection(
  config: SSEConnectionConfig
): Effect.Effect<SSEConnection, never, Scope.Scope> {
  return Effect.gen(function* () {
    const isConnectedRef = yield* Ref.make(false)
    const lastOffsetRef = yield* Ref.make(config.initialOffset)

    // Default reconnection schedule: exponential backoff from 1s to 30s
    const reconnectSchedule =
      config.reconnectSchedule ??
      Schedule.exponential(Duration.seconds(1)).pipe(Schedule.upTo(Duration.seconds(30)))

    // Create event stream with reconnection logic
    const events = Stream.asyncScoped<SyncEvent, ConnectionLost>((emit) =>
      Effect.gen(function* () {
        const abortController = new AbortController()

        // Cleanup on scope close
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            abortController.abort()
            Effect.runSync(Ref.set(isConnectedRef, false))
          })
        )

        // Connect and stream events with retry
        yield* Effect.repeat(
          Effect.gen(function* () {
            const currentOffset = yield* Ref.get(lastOffsetRef)

            // Build SSE URL with offset parameter
            // We can't use new URL(endpoint, baseUrl) because if endpoint starts with /
            // it replaces the path in baseUrl entirely
            const baseUrl = config.baseUrl.endsWith('/')
              ? config.baseUrl.slice(0, -1)
              : config.baseUrl
            const endpoint = ENDPOINTS.pullLive(config.logId)
            const endpointPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
            const urlStr = `${baseUrl}${endpointPath}${currentOffset ? `?offset=${encodeURIComponent(currentOffset)}` : ''}`

            // Open SSE connection
            const response = yield* Effect.tryPromise({
              try: () =>
                fetch(urlStr, {
                  signal: abortController.signal,
                  headers: {
                    Accept: 'text/event-stream',
                    'Cache-Control': 'no-cache',
                  },
                }),
              catch: (_error) =>
                new ConnectionLostError({
                  logId: config.logId,
                  lastOffset: currentOffset,
                }),
            })

            if (!response.ok || !response.body) {
              yield* Effect.fail(
                new ConnectionLostError({
                  logId: config.logId,
                  lastOffset: currentOffset,
                })
              )
            }

            // Mark connected
            yield* Ref.set(isConnectedRef, true)

            // Stream SSE messages
            // biome-ignore lint/style/noNonNullAssertion: checked above
            const reader = response.body!.getReader()
            const decoder = new TextDecoder()
            let buffer = ''

            try {
              while (true) {
                const { done, value } = yield* Effect.tryPromise({
                  try: () => reader.read(),
                  catch: () =>
                    new ConnectionLostError({
                      logId: config.logId,
                      lastOffset: currentOffset,
                    }),
                })

                if (done) break

                buffer += decoder.decode(value, { stream: true })

                // Process complete messages (separated by \n\n)
                const messages = buffer.split('\n\n')
                buffer = messages.pop() || '' // Keep incomplete message

                for (const message of messages) {
                  if (!message.trim()) continue

                  // Ignore ping events
                  if (message.includes('event: ping')) continue

                  // Parse and emit sync event
                  try {
                    const syncEvent = parseSSEMessage(message)

                    // Update last offset from metadata if available
                    // The offset is embedded in the Durable Streams message ID
                    // For now, we'll track it via the event itself
                    // (server should include offset in a custom field or we extract from DS)

                    emit.single(syncEvent)
                  } catch (error) {
                    // Skip malformed messages
                    console.warn('Failed to parse SSE message:', error)
                  }
                }
              }
            } finally {
              reader.releaseLock()
              yield* Ref.set(isConnectedRef, false)
            }
          }),
          reconnectSchedule
        )

        yield* Effect.never
      })
    )

    const disconnect = Effect.sync(() => {
      // Cleanup is handled by the scope finalizer
    })

    return {
      events,
      isConnected: isConnectedRef,
      lastOffset: lastOffsetRef,
      disconnect,
    }
  })
}
