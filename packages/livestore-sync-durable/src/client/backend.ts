/**
 * DurableSyncBackend: LiveStore SyncBackend implementation for Durable Streams
 */

import type { Scope } from 'effect'
import { Duration, Effect, Ref, Stream } from 'effect'
import { ENDPOINTS } from '../protocol.ts'
import type { DurableSyncMetadata, LiveStoreEvent, SyncEvent } from '../types.ts'
import { ConnectionLost as ConnectionLostError, InvalidPayload } from '../types.ts'
import { createSSEConnection } from './connection.ts'

/**
 * Pull result item matching LiveStore's PullResItem<TSyncMetadata>
 */
interface PullResItem {
  event: LiveStoreEvent
  metadata: DurableSyncMetadata
}

/**
 * LiveStore SyncBackend interface
 */
export interface SyncBackend {
  connect: Effect.Effect<void, Error, Scope.Scope>
  pull: (
    cursor: DurableSyncMetadata | null,
    options?: { live?: boolean }
  ) => Stream.Stream<PullResItem, Error>
  push: (batch: readonly LiveStoreEvent[]) => Effect.Effect<void, Error>
  ping: Effect.Effect<void, Error>
  isConnected: Ref.Ref<boolean>
  supports: {
    pullPageInfoKnown: boolean
    pullLive: boolean
  }
}

export interface DurableSyncBackendConfig {
  /** Base URL of the sync server */
  baseUrl: string
  /** Log ID to sync */
  logId: string
  /** Request timeout (default: 30s) */
  timeout?: number
}

/**
 * DurableSyncBackend: HTTP/SSE client for LiveStore-DurableStreams sync
 */
export class DurableSyncBackend implements SyncBackend {
  private readonly config: DurableSyncBackendConfig
  private readonly isConnectedRef: Ref.Ref<boolean>

  readonly supports = {
    pullPageInfoKnown: true, // We know batch sizes
    pullLive: true, // SSE streaming supported
  }

  constructor(config: DurableSyncBackendConfig) {
    this.config = config
    // Initialize with a default value - will be properly set in connect()
    this.isConnectedRef = Effect.runSync(Ref.make(false))
  }

  get isConnected(): Ref.Ref<boolean> {
    return this.isConnectedRef
  }

  /**
   * Connect to the sync backend (no-op, we connect on-demand)
   */
  readonly connect = Effect.gen(
    function* (this: DurableSyncBackend) {
      // Connection is established lazily on first pull/push
      // Mark as connected immediately for LiveStore compatibility
      yield* Ref.set(this.isConnectedRef, true)
    }.bind(this)
  )

  /**
   * Pull events from the server (batch or live mode)
   */
  pull(
    cursor: DurableSyncMetadata | null,
    options?: { live?: boolean }
  ): Stream.Stream<PullResItem, Error> {
    const self = this

    if (options?.live) {
      // Live mode: SSE streaming
      return Stream.unwrapScoped(
        Effect.gen(function* () {
          const connection = yield* createSSEConnection({
            baseUrl: self.config.baseUrl,
            logId: self.config.logId,
            initialOffset: cursor?.offset ?? null,
          })

          // Sync connection status - watch for changes
          yield* Effect.fork(
            Effect.gen(function* () {
              // Subscribe to connection status changes
              let lastConnected = yield* Ref.get(connection.isConnected)
              yield* Effect.repeat(
                Effect.gen(function* () {
                  const connected = yield* Ref.get(connection.isConnected)
                  if (connected !== lastConnected) {
                    yield* Ref.set(self.isConnectedRef, connected)
                    lastConnected = connected
                  }
                }),
                { while: () => true }
              )
            })
          )

          // Map SyncEvent to PullResItem
          return Stream.map(connection.events, (syncEvent: SyncEvent) => ({
            event: syncEvent.event,
            metadata: {
              offset: 'unknown', // TODO: Extract from DS message ID
            } as DurableSyncMetadata,
          }))
        })
      )
    }

    // Batch mode: HTTP POST
    return Stream.fromIterableEffect(
      Effect.gen(function* () {
        const requestBody = {
          logId: self.config.logId,
          fromOffset: cursor?.offset,
          limit: 100, // Default batch size
        }

        const response = yield* self.fetchJSON<{
          events: SyncEvent[]
          metadata: { offset: string }
          hasMore: boolean
        }>(ENDPOINTS.pull(self.config.logId), 'POST', requestBody)

        // Convert SyncEvents to PullResItems
        return response.events.map((syncEvent) => ({
          event: syncEvent.event,
          metadata: {
            offset: response.metadata.offset,
          } as DurableSyncMetadata,
        }))
      })
    )
  }

  /**
   * Push events to the server
   */
  readonly push = (batch: readonly LiveStoreEvent[]): Effect.Effect<void, Error> => {
    const self = this

    return Effect.gen(function* () {
      if (batch.length === 0) return

      const requestBody = {
        logId: self.config.logId,
        events: [...batch],
      }

      const response = yield* self.fetchJSON<{
        success: boolean
        count: number
        metadata: { offset: string }
      }>(ENDPOINTS.push(self.config.logId), 'POST', requestBody)

      if (!response.success) {
        yield* Effect.fail(
          new InvalidPayload({
            reason: 'Push rejected by server',
            payload: batch,
          })
        )
      }

      // TODO: Handle SeqNumConflict - server should return expected vs received
      // For now, we assume optimistic success
    })
  }

  /**
   * Ping the server to check connectivity
   */
  readonly ping = Effect.gen(
    function* (this: DurableSyncBackend) {
      const response = yield* this.fetchJSON<{ ok: boolean; timestamp: number }>(
        ENDPOINTS.ping(this.config.logId),
        'GET'
      )

      if (!response.ok) {
        yield* Effect.fail(
          new ConnectionLostError({
            logId: this.config.logId,
            lastOffset: null,
          })
        )
      }

      yield* Ref.set(this.isConnectedRef, true)
    }.bind(this)
  )

  /**
   * Helper: fetch JSON with timeout and error handling
   */
  private fetchJSON<T>(
    endpoint: string,
    method: 'GET' | 'POST',
    body?: unknown
  ): Effect.Effect<T, Error> {
    const self = this
    const timeout = this.config.timeout ?? 30_000

    return Effect.gen(function* () {
      const url = new URL(endpoint, self.config.baseUrl)

      const response = yield* Effect.tryPromise({
        try: () =>
          fetch(url.toString(), {
            method,
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: body ? JSON.stringify(body) : undefined,
          }),
        catch: (_error) =>
          new ConnectionLostError({
            logId: self.config.logId,
            lastOffset: null,
          }),
      }).pipe(Effect.timeout(Duration.millis(timeout)))

      if (!response) {
        yield* Effect.fail(
          new ConnectionLostError({
            logId: self.config.logId,
            lastOffset: null,
          })
        )
      }

      if (!response.ok) {
        const errorText = yield* Effect.tryPromise(() => response.text())
        yield* Effect.fail(
          new InvalidPayload({
            reason: `HTTP ${response.status}: ${errorText}`,
            payload: { endpoint, method, body },
          })
        )
      }

      const json = yield* Effect.tryPromise({
        try: () => response.json(),
        catch: (_error) =>
          new InvalidPayload({
            reason: 'Invalid JSON response',
            payload: _error,
          }),
      })

      return json as T
    })
  }
}
