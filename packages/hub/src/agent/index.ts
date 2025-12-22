/**
 * Agent module - LLM orchestration and tool execution
 *
 * Exports:
 * - AgentRunner: Main class for running agent conversations
 * - Tool utilities: Functions for tool routing and management
 *
 * The AgentRunner handles the complete agent execution loop:
 * - Calls LLM with conversation history and available tools
 * - Routes tool calls to appropriate workers via StreamManager
 * - Manages approval flow for destructive operations
 * - Handles retries with exponential backoff
 * - Emits events to clients for real-time updates
 */

export { type AgentConfig, AgentRunner } from "./runner.js";
export {
  type AnthropicTool,
  findWorkerForTool,
  getAvailableTools,
  getToolFromWorker,
  requiresApproval,
  routeToolCall,
} from "./tools.js";
