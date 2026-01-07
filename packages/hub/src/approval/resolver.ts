/**
 * Tool access resolver - determines if a tool needs approval based on thread/global config
 *
 * Implements three-state tool access control:
 * - 'disabled': Tool is not available (reject with error)
 * - 'approval': Tool requires user approval (existing behavior)
 * - 'auto': Tool is auto-approved (no approval needed)
 */

import type { ToolAccessLevel, ToolConfig } from '@remy/core'
import { getThread } from '../db/queries/threads.js'
import { getToolDefaults } from '../db/queries/settings.js'

/**
 * Result of tool access resolution
 */
export interface ToolAccessResolution {
  /** Access level for the tool */
  accessLevel: ToolAccessLevel
  /** Whether approval is needed (derived from accessLevel) */
  needsApproval: boolean
  /** Whether tool is disabled */
  isDisabled: boolean
}

/**
 * Resolve tool access level for a given tool and thread
 *
 * Resolution order:
 * 1. Get thread's toolConfig (if exists)
 * 2. If thread config exists, use it
 * 3. Otherwise, get global defaults from settings
 * 4. Look up tool name in config
 * 5. Default to 'approval' if tool not in config
 *
 * @param threadId - Thread ID to get context from
 * @param toolName - Name of the tool being called
 * @returns Tool access resolution with access level and derived flags
 */
export async function resolveToolAccess(
  threadId: string,
  toolName: string
): Promise<ToolAccessResolution> {
  // Step 1 & 2: Get thread's toolConfig
  const thread = await getThread(threadId)
  let toolConfig: ToolConfig | null = thread?.toolConfig ?? null

  // Step 3: If no thread config, get global defaults
  if (!toolConfig) {
    toolConfig = await getToolDefaults()
  }

  // Step 4 & 5: Look up tool in config, default to 'approval'
  const accessLevel: ToolAccessLevel = toolConfig?.[toolName] ?? 'approval'

  // Derive flags from access level
  return {
    accessLevel,
    needsApproval: accessLevel === 'approval',
    isDisabled: accessLevel === 'disabled',
  }
}

/**
 * Check if a tool is disabled
 *
 * Convenience function for quick checks before executing a tool.
 *
 * @param threadId - Thread ID to get context from
 * @param toolName - Name of the tool being called
 * @returns true if tool is disabled and should be blocked
 */
export async function isToolDisabled(threadId: string, toolName: string): Promise<boolean> {
  const resolution = await resolveToolAccess(threadId, toolName)
  return resolution.isDisabled
}

/**
 * Check if a tool needs approval
 *
 * Convenience function for approval checks.
 *
 * @param threadId - Thread ID to get context from
 * @param toolName - Name of the tool being called
 * @returns true if tool needs approval
 */
export async function doesToolNeedApproval(threadId: string, toolName: string): Promise<boolean> {
  const resolution = await resolveToolAccess(threadId, toolName)
  return resolution.needsApproval
}
