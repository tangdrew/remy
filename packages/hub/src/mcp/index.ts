/**
 * MCP Server Module - Exposes worker tools to OpenCode
 *
 * Exports:
 * - createRemyMcpServer: Main MCP server factory
 * - executeOnWorker: Execute tool on worker
 * - handleWorkerResult: Handle tool result from worker
 * - getAvailableTools: Get all available tools
 * - parseToolName: Parse remy:workerId:toolName format
 * - createTransport: Create MCP transport
 */

export {
  clearAllPendingCalls,
  executeOnWorker,
  getPendingCallCount,
  handleWorkerResult,
} from './executor.js'
export type { RemyMcpServerConfig } from './server.js'
export { createRemyMcpServer } from './server.js'
export type { McpTool } from './tools.js'
export { getAvailableTools, parseToolName } from './tools.js'
export type { TransportConfig } from './transport.js'
export { createStdioTransport, createTransport } from './transport.js'
