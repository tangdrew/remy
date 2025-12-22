/**
 * ApprovalManager - pauses tool execution for destructive operations
 *
 * Manages approval flow:
 * 1. Check if tool needs approval (destructiveHint annotation)
 * 2. Create approval record in DB
 * 3. Emit approval.requested event to clients
 * 4. Wait for decision (with timeout)
 * 5. Return decision to caller
 *
 * Design: Deep module with simple interface
 * - requestApproval() - request approval for a tool call
 * - resolveApproval() - resolve a pending approval
 * - needsApproval() - check if a tool needs approval
 */

import type {
  Approval,
  ApprovalDecision,
  ApprovalStatus,
  ToolCall,
  ToolDefinition,
} from "@remy/core";
import type { ApprovalRequestedEvent } from "@remy/core/protocol";
import type { StreamManager } from "../streams";
import { getClientsForThread } from "../registry/clients.js";
import {
  createApproval,
  getApproval,
  getApprovalByCallId,
  markExpiredApprovals,
  updateApproval,
} from "./queries";
import { createSyntheticToolCall, type McpApprovalResult } from "./mcp.js";

/**
 * Default timeout for approvals: 5 minutes
 */
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * ApprovalManager - manages approval flow for destructive tool calls
 *
 * Deep module: Simple interface (3 methods) hides complexity of:
 * - Database persistence
 * - Event emission to clients
 * - Timeout handling
 * - Decision waiting/polling
 */
export class ApprovalManager {
  private streamManager: StreamManager;
  private pendingResolvers = new Map<
    string,
    {
      resolve: (decision: ApprovalStatus) => void;
      reject: (error: Error) => void;
      timeoutId: NodeJS.Timeout;
    }
  >();

  constructor(streamManager: StreamManager) {
    this.streamManager = streamManager;

    // Periodically check for expired approvals
    setInterval(() => {
      this.checkExpiredApprovals();
    }, 60000); // Check every minute
  }

  /**
   * Check if a tool needs approval
   *
   * @param tool - Tool definition
   * @returns true if tool has destructiveHint annotation
   */
  needsApproval(tool: ToolDefinition): boolean {
    return tool.annotations?.destructiveHint === true;
  }

  /**
   * Request approval for a tool call
   *
   * Creates approval record, emits event to clients, and waits for decision
   *
   * @param toolCall - Tool call that needs approval
   * @param tool - Tool definition
   * @returns Promise that resolves with the approval decision
   */
  async requestApproval(
    toolCall: ToolCall,
    tool: ToolDefinition,
  ): Promise<ApprovalDecision> {
    // Calculate timeout
    const timeoutMs = tool.annotations?.approvalTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    const expiresAt = new Date(Date.now() + timeoutMs);

    // Create approval record
    const approval = await createApproval({
      threadId: toolCall.threadId,
      callId: toolCall.id,
      tool: toolCall.tool,
      arguments: toolCall.arguments,
      summary: this.generateSummary(toolCall, tool),
      expiresAt,
    });

    // Emit event to all clients connected to this thread
    const event: ApprovalRequestedEvent = {
      type: "approval.requested",
      approval,
    };

    // Broadcast to clients subscribed to this thread
    await this.broadcastToClients(event, approval.threadId);

    // Wait for decision or timeout
    const decision = await this.waitForDecision(approval.id, timeoutMs);

    return {
      approvalId: approval.id,
      decision: decision === "approved" ? "approved" : "denied",
    };
  }

  /**
   * Resolve a pending approval
   *
   * @param id - Approval ID
   * @param decision - 'approved' or 'denied'
   * @param decidedBy - ID of user/client who made the decision
   */
  async resolveApproval(
    id: string,
    decision: "approved" | "denied",
    decidedBy?: string,
  ): Promise<void> {
    // Update approval in DB
    const approval = await updateApproval(id, {
      status: decision,
      decidedBy: decidedBy ?? undefined,
      decidedAt: new Date(),
    });

    if (!approval) {
      throw new Error(`Approval ${id} not found`);
    }

    // Resolve the pending promise
    const resolver = this.pendingResolvers.get(id);
    if (resolver) {
      clearTimeout(resolver.timeoutId);
      resolver.resolve(decision);
      this.pendingResolvers.delete(id);
    }
  }

  /**
   * Wait for approval decision
   *
   * @param approvalId - Approval ID
   * @param timeoutMs - Timeout in milliseconds
   * @returns Promise that resolves with approval status
   */
  private waitForDecision(
    approvalId: string,
    timeoutMs: number,
  ): Promise<ApprovalStatus> {
    return new Promise((resolve, reject) => {
      // Set timeout
      const timeoutId = setTimeout(async () => {
        // Mark as expired in DB
        await updateApproval(approvalId, {
          status: "expired",
        });

        // Clean up resolver
        this.pendingResolvers.delete(approvalId);

        // Resolve with expired status
        resolve("expired");
      }, timeoutMs);

      // Store resolver for when resolveApproval is called
      this.pendingResolvers.set(approvalId, {
        resolve,
        reject,
        timeoutId,
      });
    });
  }

  /**
   * Generate a human-readable summary for an approval
   *
   * @param toolCall - Tool call
   * @param tool - Tool definition
   * @returns Summary string
   */
  private generateSummary(toolCall: ToolCall, tool: ToolDefinition): string {
    const args = toolCall.arguments as Record<string, unknown>;

    // Try to generate a meaningful summary based on common patterns
    if (args.path || args.file || args.filePath) {
      const path = args.path || args.file || args.filePath;
      return `${tool.name}: ${path}`;
    }

    if (args.command) {
      return `${tool.name}: ${args.command}`;
    }

    if (args.message) {
      return `${tool.name}: ${args.message}`;
    }

    // Fallback to tool name
    return tool.name;
  }

  /**
   * Broadcast event to connected clients subscribed to a thread
   *
   * @param event - Event to broadcast
   * @param threadId - Thread ID to filter by (broadcasts to subscribers only)
   */
  private async broadcastToClients(
    event: ApprovalRequestedEvent,
    threadId: string,
  ): Promise<void> {
    // Get all connected clients
    const connectedEntities = this.streamManager.getConnectedEntities();
    const connectedClients = connectedEntities
      .filter((entity) => entity.type === "client")
      .map((entity) => entity.id);

    // Get clients subscribed to this thread
    const subscribedClients = await getClientsForThread(threadId);

    // Filter to only connected clients that are subscribed to the thread
    const targetClients = connectedClients.filter((clientId) =>
      subscribedClients.includes(clientId),
    );

    // If no subscribers, fall back to broadcasting to all connected clients
    // This ensures backwards compatibility and prevents missed approvals
    const clientsToNotify =
      targetClients.length > 0 ? targetClients : connectedClients;

    for (const clientId of clientsToNotify) {
      this.streamManager.publish("client", clientId, event);
    }
  }

  /**
   * Check for expired approvals and mark them
   */
  private async checkExpiredApprovals(): Promise<void> {
    try {
      const count = await markExpiredApprovals();
      if (count > 0) {
        console.log(`Marked ${count} approval(s) as expired`);
      }
    } catch (error) {
      console.error("Error checking expired approvals:", error);
    }
  }

  /**
   * Get approval status for a tool call
   *
   * @param callId - Tool call ID
   * @returns Approval or null if not found
   */
  async getApprovalForCall(callId: string): Promise<Approval | null> {
    return getApprovalByCallId(callId);
  }

  /**
   * Request approval for an MCP tool call
   *
   * Creates a synthetic tool call for the approval system from MCP context.
   * This allows MCP servers to use the same approval flow as Anthropic SDK.
   *
   * @param workerId - Worker ID executing the tool
   * @param toolName - Name of the tool being executed
   * @param args - Tool arguments
   * @param toolDef - Tool definition (for destructiveHint, timeout, etc.)
   * @param threadId - Thread ID for approval tracking (required)
   * @returns Promise resolving to approval status
   */
  async requestApprovalMcp(
    workerId: string,
    toolName: string,
    args: unknown,
    toolDef: ToolDefinition,
    threadId: string,
  ): Promise<McpApprovalResult> {
    // Create synthetic tool call for approval system
    const syntheticToolCall = createSyntheticToolCall(
      workerId,
      toolName,
      args,
      threadId,
    );

    // Use existing approval flow
    const decision = await this.requestApproval(syntheticToolCall, toolDef);

    // Map to MCP result format
    return {
      status: decision.decision === "approved" ? "approved" : "denied",
    };
  }

  /**
   * Cancel a pending approval
   *
   * @param id - Approval ID
   */
  async cancelApproval(id: string): Promise<void> {
    const approval = await getApproval(id);

    if (!approval) {
      throw new Error(`Approval ${id} not found`);
    }

    if (approval.status !== "pending") {
      throw new Error(
        `Approval ${id} is not pending (status: ${approval.status})`,
      );
    }

    // Mark as denied
    await this.resolveApproval(id, "denied", "system");
  }

  /**
   * Cleanup on shutdown
   */
  async destroy(): Promise<void> {
    // Reject all pending approvals
    for (const [_id, resolver] of this.pendingResolvers.entries()) {
      clearTimeout(resolver.timeoutId);
      resolver.reject(new Error("ApprovalManager shutting down"));
    }
    this.pendingResolvers.clear();
  }
}
