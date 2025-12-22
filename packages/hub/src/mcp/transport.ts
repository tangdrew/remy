/**
 * MCP Transport - Stdio transport for MCP server
 *
 * Provides stdio-based communication for MCP protocol.
 * This allows OpenCode to spawn the MCP server as a subprocess
 * and communicate via stdin/stdout.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

/**
 * Create a stdio transport for MCP server
 *
 * @returns StdioServerTransport instance
 */
export function createStdioTransport(): StdioServerTransport {
  return new StdioServerTransport();
}

/**
 * Transport configuration options
 */
export interface TransportConfig {
  type: "stdio";
  // Future: could add HTTP transport options here
}

/**
 * Create transport based on configuration
 *
 * @param config - Transport configuration
 * @returns Transport instance
 */
export function createTransport(config: TransportConfig): StdioServerTransport {
  if (config.type === "stdio") {
    return createStdioTransport();
  }

  throw new Error(`Unsupported transport type: ${config.type}`);
}
