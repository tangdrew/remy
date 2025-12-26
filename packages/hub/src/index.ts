/**
 * @remy/hub - PACS Hub Server
 *
 * Central coordinator for the Remy PACS system:
 * - Stores threads, messages, and tool calls in SQLite via Drizzle ORM
 * - Manages worker and client connections
 * - Routes tool calls to workers
 * - Handles approval workflows
 * - Orchestrates LLM conversations with tool use
 */

export * from './agent/index.js'
export * from './approval/index.js'
export { createDrizzleDatabase, type HubDatabase } from './db/drizzle-client.js'
// Export specific schema items to avoid conflicts with registry types
export {
  approvals,
  clients as clientsTable,
  clientSubscriptions,
  messages,
  outbox,
  schedules,
  sessionMappings,
  threads,
  toolCalls,
  workers as workersTable,
  type Approval,
  type Client as ClientRow,
  type ClientSubscription,
  type Message,
  type NewApproval,
  type NewClient,
  type NewClientSubscription,
  type NewMessage,
  type NewOutboxEvent,
  type NewSchedule,
  type NewSessionMapping,
  type NewThread,
  type NewToolCall,
  type NewWorker,
  type OutboxEvent,
  type Schedule,
  type SessionMapping,
  type Thread,
  type ToolCall,
  type Worker as WorkerRow,
} from './db/drizzle-schema.js'
export * from './registry/index.js'
export { createServer, type Server, type ServerOptions } from './server.js'
export { StreamManager } from './streams/index.js'
