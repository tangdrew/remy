/**
 * Agent module - LLM orchestration and tool execution
 *
 * Exports:
 * - AgentRunner: Main class for running agent conversations
 * - Tool utilities: Functions for tool routing and management
 */

export { type AgentConfig, AgentRunner } from './runner.js'
export {
  type AnthropicTool,
  findWorkerForTool,
  getAvailableTools,
  getToolFromWorker,
  requiresApproval,
  routeToolCall,
} from './tools.js'
