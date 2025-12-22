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

export { createRemyMcpServer } from "./server.js";
export type { RemyMcpServerConfig } from "./server.js";

export {
  executeOnWorker,
  handleWorkerResult,
  getPendingCallCount,
  clearAllPendingCalls,
} from "./executor.js";

export { getAvailableTools, parseToolName } from "./tools.js";
export type { McpTool } from "./tools.js";

export { createTransport, createStdioTransport } from "./transport.js";
export type { TransportConfig } from "./transport.js";
