/**
 * Agent module - LLM orchestration and tool execution
 *
 * Exports:
 * - AgentRunner: Main class for running agent conversations
 * - Tool utilities: Functions for tool routing and management
 */

export { AgentRunner, type AgentConfig } from './runner.js'
export {
  getAvailableTools,
  routeToolCall,
  findWorkerForTool,
  requiresApproval,
  getToolFromWorker,
  type AnthropicTool,
} from './tools.js'
