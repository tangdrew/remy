/**
 * @remy/hub - PACS Hub Server
 *
 * Central coordinator for the Remy PACS system:
 * - Stores threads, messages, and tool calls in LiveStore
 * - Manages worker and client connections
 * - Routes tool calls to workers
 * - Handles approval workflows
 * - Orchestrates LLM conversations with tool use
 */

export * from './agent/index.js'
export * from './approval/index.js'
export {
  createStore,
  events,
  getCurrentStore,
  getStore,
  type Store,
  schema,
  setStore,
  tables,
} from './db/client.js'
export * from './registry/index.js'
export { createServer, type Server, type ServerOptions } from './server.js'
export { StreamManager } from './streams/index.js'
// Hub Sync infrastructure - reads directly from LiveStore's eventlog database
export { createHubSyncServer, type HubSyncServerConfig } from './sync-server.js'
export { createHubSyncBackend, type HubSyncBackendConfig } from './sync-client.js'
