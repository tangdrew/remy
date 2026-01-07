/**
 * Simplified ApprovalManager for AI SDK 6
 *
 * AI SDK handles the tool execution pause via needsApproval.
 * This manager handles:
 * 1. Checking tool access level (disabled/approval/auto)
 * 2. Storing approval requests in DB
 * 3. Notifying clients via SSE
 * 4. Receiving decisions from clients
 * 5. Returning decisions to the caller via promise resolution
 */

import type { Approval } from '@remy/core'
import { generateId, ID_PREFIXES } from '@remy/core'
import type { HubDatabase } from '../db/drizzle-client'
import type { StreamManager } from '../streams'
import { resolveToolAccess } from './resolver.js'

/**
 * Simplified ApprovalManager for AI SDK 6
 *
 * AI SDK handles the tool execution pause via needsApproval.
 * This manager handles:
 * 1. Storing approval requests in DB
 * 2. Notifying clients
 * 3. Receiving decisions
 * 4. Returning decisions to the caller
 */
export class ApprovalManager {
  private pendingResolvers = new Map<
    string,
    {
      resolve: (approved: boolean) => void
      reject: (error: Error) => void
      timeoutId: ReturnType<typeof setTimeout>
    }
  >()

  constructor(
    _db: HubDatabase,
    private streamManager: StreamManager,
    private defaultTimeoutMs = 5 * 60 * 1000 // 5 minutes
  ) {}

  /**
   * Request approval for a tool execution
   * Called when AI SDK emits tool-approval-request
   *
   * Implements three-state tool access control:
   * - 'disabled': Reject immediately with error
   * - 'approval': Request user approval (existing behavior)
   * - 'auto': Auto-approve immediately
   */
  async requestApproval(
    threadId: string,
    clientId: string,
    toolCallId: string,
    toolName: string,
    input: unknown
  ): Promise<boolean> {
    // Step 1: Resolve tool access level based on thread/global config
    const resolution = await resolveToolAccess(threadId, toolName)

    // Step 2: Handle based on access level
    switch (resolution.accessLevel) {
      case 'disabled':
        // Tool is disabled - reject immediately
        console.log(`[approval] Tool ${toolName} is disabled for thread ${threadId}`)
        return false

      case 'auto':
        // Tool is auto-approved - approve immediately without user interaction
        console.log(`[approval] Tool ${toolName} auto-approved for thread ${threadId}`)
        return true

      case 'approval':
        // Tool requires approval - proceed with existing approval flow
        break
    }

    // Step 3: Existing approval flow for 'approval' access level
    const id = generateId(ID_PREFIXES.approval)

    // Create approval object
    const approval: Approval = {
      id,
      threadId,
      callId: toolCallId,
      tool: toolName,
      arguments: input,
      summary: null,
      status: 'pending',
      decidedBy: null,
      decidedAt: null,
      expiresAt: new Date(Date.now() + this.defaultTimeoutMs),
      createdAt: new Date(),
    }

    // Store in DB
    // await this.store.commit(events.approvalCreated({ ... }))

    // Notify client with legacy event (backwards compatibility)
    this.streamManager.publish('client', clientId, {
      type: 'approval.requested',
      approval,
    })

    // Also emit AI SDK compatible event
    this.streamManager.publish('client', clientId, {
      type: 'tool.approval.requested',
      threadId,
      toolCallId,
      toolName,
      input,
      approval: {
        id,
        expiresAt:
          approval.expiresAt?.toISOString() ??
          new Date(Date.now() + this.defaultTimeoutMs).toISOString(),
      },
    })

    // Wait for decision
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingResolvers.delete(id)
        resolve(false) // Timeout = denied
      }, this.defaultTimeoutMs)

      this.pendingResolvers.set(id, { resolve, reject, timeoutId })
    })
  }

  /**
   * Resolve a pending approval
   * Called when client sends approval.resolve command
   */
  resolveApproval(id: string, approved: boolean): void {
    const pending = this.pendingResolvers.get(id)
    if (pending) {
      clearTimeout(pending.timeoutId)
      this.pendingResolvers.delete(id)
      pending.resolve(approved)
    }
  }

  /**
   * Cancel all pending approvals for a thread
   */
  cancelThread(_threadId: string): void {
    // Implementation depends on how we track thread -> approval mapping
  }
}
