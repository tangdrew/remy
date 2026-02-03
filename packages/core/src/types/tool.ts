/**
 * Tool entities - tool calls, definitions, and plugin system
 */

export type ToolCallStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

/**
 * Tool access levels for approval configuration
 */
export type ToolAccessLevel = 'disabled' | 'approval' | 'auto'

/**
 * Tool configuration mapping tool names to access levels
 */
export type ToolConfig = Record<string, ToolAccessLevel>

/**
 * Resource-level permissions for specific tools
 */
export interface ResourcePermissions {
  /** Filesystem: allowed directory paths */
  allowedPaths?: string[]
  /** Shell: allowed command prefixes */
  allowedCommands?: string[]
  /** Generic: allowed resource identifiers (domains, etc.) */
  allowedResources?: string[]
}

/**
 * Combined permission configuration
 */
export interface PermissionConfig {
  /** Tool-level access controls */
  tools: ToolConfig
  /** Resource-level permissions keyed by tool name */
  resources: Record<string, ResourcePermissions>
}

/**
 * Scope for remembering approval decisions
 */
export type RememberScope = 'once' | 'thread' | 'global'

export interface ToolCall {
  id: string
  threadId: string
  tool: string
  arguments: unknown
  workerId: string | null
  status: ToolCallStatus
  result: unknown | null
  error: unknown | null
  startedAt: Date | null
  completedAt: Date | null
  createdAt: Date
}

export interface CreateToolCallInput {
  id?: string
  threadId: string
  tool: string
  arguments: unknown
  workerId?: string
}

export interface UpdateToolCallInput {
  workerId?: string
  status?: ToolCallStatus
  result?: unknown
  error?: unknown
  startedAt?: Date
  completedAt?: Date
}

/**
 * Tool plugin system types
 */

export interface JsonSchema {
  type?: string
  properties?: Record<string, JsonSchema>
  items?: JsonSchema
  required?: string[]
  description?: string
  enum?: unknown[]
  [key: string]: unknown
}

export interface ToolDefinition {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: {
    destructiveHint?: boolean
    readOnlyHint?: boolean
    idempotentHint?: boolean
    approvalTimeoutMs?: number
  }
}

export interface ToolResult {
  [key: string]: unknown
}

export interface ToolError {
  message: string
  code?: string
  details?: unknown
}

export interface ToolPlugin {
  /** Unique namespace for this plugin's tools */
  namespace: string

  /** Tool definitions (MCP-compatible schema) */
  tools: ToolDefinition[]

  /** Initialize plugin (called once on load) */
  init?(config: unknown): Promise<void>

  /** Execute a tool call */
  execute(toolName: string, args: unknown): Promise<ToolResult>

  /** Cleanup on shutdown */
  destroy?(): Promise<void>
}
