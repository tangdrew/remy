/**
 * Client-side exports for LiveStore sync
 */

// Re-export shared types for client use
export * from '../shared/index.ts'

// Client implementation
export type { DurableSyncBackendConfig, SyncBackend } from './backend.ts'
export { DurableSyncBackend } from './backend.ts'
export type { SSEConnection, SSEConnectionConfig } from './connection.ts'
export { createSSEConnection } from './connection.ts'

// Factory function
import type { DurableSyncBackendConfig, SyncBackend } from './backend.ts'
import { DurableSyncBackend } from './backend.ts'

/**
 * Create a DurableSyncBackend instance for LiveStore sync
 *
 * @param config - Configuration for the sync backend
 * @returns SyncBackend instance ready to connect
 *
 * @example
 * ```typescript
 * const backend = createDurableSyncBackend({
 *   baseUrl: 'https://sync.example.com',
 *   logId: 'my-log-123',
 *   timeout: 30_000,
 * })
 *
 * // Use with LiveStore
 * const store = await makeStore({
 *   syncBackend: backend,
 *   // ...
 * })
 * ```
 */
export function createDurableSyncBackend(config: DurableSyncBackendConfig): SyncBackend {
  return new DurableSyncBackend(config)
}
