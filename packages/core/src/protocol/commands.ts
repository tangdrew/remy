/**
 * Protocol Command Types
 *
 * Command type definitions for thread and system operations.
 */

import type { Thread, ToolConfig } from '../types'

// ============================================================================
// Thread Commands
// ============================================================================

/**
 * Command to update a thread's tool configuration
 */
export interface ThreadUpdateToolConfigCommand {
  type: 'thread.updateToolConfig'
  threadId: string
  toolConfig: ToolConfig
}

/**
 * All command types
 */
export type Command = ThreadUpdateToolConfigCommand

// ============================================================================
// Type Guards
// ============================================================================

export function isThreadUpdateToolConfigCommand(
  cmd: Command
): cmd is ThreadUpdateToolConfigCommand {
  return cmd.type === 'thread.updateToolConfig'
}
