/**
 * Client-side exports for LiveStore sync
 */

// Re-export shared types for client use
export * from "../shared/index.ts";

// Client implementation - proxy-based backend (for web/TUI clients)
export type { DurableSyncBackendConfig, SyncBackendConfig } from "./backend.ts";
export { DurableSyncBackend, createDurableSyncBackend } from "./backend.ts";

// DS-native backend (for hub - talks directly to Durable Streams)
export type { DSNativeBackendConfig } from "./ds-native-backend.ts";
export { createDSNativeSyncBackend } from "./ds-native-backend.ts";

// SSE connection utilities
export type { SSEConnection, SSEConnectionConfig } from "./connection.ts";
export { createSSEConnection } from "./connection.ts";
