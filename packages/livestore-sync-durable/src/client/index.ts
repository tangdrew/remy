/**
 * Client-side exports for LiveStore sync
 */

// Re-export shared types for client use
export * from '../shared/index.ts'

// Client implementation
export type { DurableSyncBackendConfig, SyncBackendConfig } from './backend.ts'
export { DurableSyncBackend, createDurableSyncBackend } from './backend.ts'
export type { SSEConnection, SSEConnectionConfig } from './connection.ts'
export { createSSEConnection } from './connection.ts'
