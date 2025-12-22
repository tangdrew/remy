/**
 * Agent Runner - orchestrates LLM conversations with tool use
 *
 * The AgentRunner manages the agent loop:
 * 1. Builds conversation history from thread
 * 2. Calls LLM with available tools
 * 3. Routes tool calls to workers
 * 4. Continues conversation with tool results
 * 5. Handles cancellation and errors
 */

import Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlock,
  MessageParam,
  TextBlock,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages";
import type { Message } from "@remy/core/types/message";
import type {
  ToolCallCommand,
  ToolResultEvent,
} from "@remy/core/protocol/worker";
import type {
  ToolCallingEvent,
  ToolResultEvent as ClientToolResultEvent,
} from "@remy/core/protocol/client";
import type { Database } from "../db/client.js";
import { createMessage, listMessages } from "../db/queries/messages.js";
import { updateThread } from "../db/queries/threads.js";
import { createToolCall, updateToolCall } from "../db/queries/tool-calls.js";
import {
  getAvailableTools,
  getToolFromWorker,
  routeToolCall,
} from "./tools.js";
import type { StreamManager } from "../streams/index.js";
import type { ApprovalManager } from "../approval/manager.js";

/**
 * Configuration for AgentRunner
 */
export interface AgentConfig {
  /** Anthropic API key */
  apiKey: string;
  /** Model to use (default: claude-haiku-4-5-20251001) */
  model?: string;
  /** Maximum tokens to generate (default: 4096) */
  maxTokens?: number;
  /** System prompt (optional) */
  systemPrompt?: string;
  /** StreamManager for worker/client communication */
  streamManager: StreamManager;
  /** ApprovalManager for tool approval flow */
  approvalManager: ApprovalManager;
  /** Timeout for tool execution in ms (default: 30000) */
  toolTimeoutMs?: number;
  /** Maximum retries for transient failures (default: 3) */
  maxRetries?: number;
}

/**
 * AgentRunner manages LLM conversations with tool execution
 *
 * Example usage:
 * ```typescript
 * const runner = new AgentRunner(db, { apiKey: process.env.ANTHROPIC_API_KEY })
 * await runner.run('thread_123', 'What's on my calendar?')
 * ```
 */
export class AgentRunner {
  private client: Anthropic;
  private db: Database;
  private config: Required<
    Omit<AgentConfig, "streamManager" | "approvalManager">
  > & {
    streamManager: StreamManager;
    approvalManager: ApprovalManager;
    toolTimeoutMs: number;
    maxRetries: number;
  };
  private cancelRequested = false;
  private pendingToolResults = new Map<
    string,
    {
      resolve: (result: ToolResultEvent) => void;
      reject: (error: Error) => void;
      timeoutId: NodeJS.Timeout;
    }
  >();

  constructor(db: Database, config: AgentConfig) {
    this.db = db;
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.config = {
      apiKey: config.apiKey,
      model: config.model || "claude-haiku-4-5-20251001",
      maxTokens: config.maxTokens || 4096,
      systemPrompt: config.systemPrompt || "You are a helpful AI assistant.",
      streamManager: config.streamManager,
      approvalManager: config.approvalManager,
      toolTimeoutMs: config.toolTimeoutMs || 30000,
      maxRetries: config.maxRetries || 3,
    };
  }

  /**
   * Run the agent for a thread with a new user message
   *
   * This is the main entry point for starting or continuing a conversation.
   *
   * @param threadId - Thread ID to run in
   * @param userMessage - User's message content
   * @returns Final assistant message
   */
  async run(threadId: string, userMessage: string): Promise<string> {
    console.log("[AgentRunner] run() called for thread:", threadId);
    this.cancelRequested = false;

    // NOTE: User message is already created by server.ts before calling run()
    // Do NOT create a duplicate message here

    // Update thread status to active
    console.log("[AgentRunner] Updating thread status to active");
    await updateThread(threadId, { status: "active" });

    try {
      // Run agent loop
      console.log("[AgentRunner] Starting agent loop");
      const response = await this.agentLoop(threadId);
      console.log(
        "[AgentRunner] Agent loop completed with response:",
        response.substring(0, 100),
      );

      // Update thread status to completed
      await updateThread(threadId, { status: "completed" });

      return response;
    } catch (error) {
      console.error("[AgentRunner] Error in agent loop:", error);
      // Update thread status to error
      await updateThread(threadId, { status: "error" });
      throw error;
    }
  }

  /**
   * Continue an existing conversation
   *
   * Continues the agent loop from the current state of the thread.
   *
   * @param threadId - Thread ID to continue
   * @returns Final assistant message
   */
  async continue(threadId: string): Promise<string> {
    this.cancelRequested = false;

    // Update thread status to active
    await updateThread(threadId, { status: "active" });

    try {
      const response = await this.agentLoop(threadId);

      // Update thread status to completed
      await updateThread(threadId, { status: "completed" });

      return response;
    } catch (error) {
      // Update thread status to error
      await updateThread(threadId, { status: "error" });
      throw error;
    }
  }

  /**
   * Cancel the current agent execution
   *
   * Sets a flag that will stop the agent loop at the next safe point.
   */
  cancel(): void {
    this.cancelRequested = true;
  }

  /**
   * Handle tool result from worker
   *
   * Called when a worker sends a tool.result event.
   * Resolves the pending promise for the corresponding tool call.
   *
   * @param result - Tool result event from worker
   */
  handleToolResult(result: ToolResultEvent): void {
    const pending = this.pendingToolResults.get(result.callId);

    if (!pending) {
      console.warn(
        `Received tool result for unknown call ID: ${result.callId}`,
      );
      return;
    }

    clearTimeout(pending.timeoutId);
    pending.resolve(result);
    this.pendingToolResults.delete(result.callId);
  }

  /**
   * Main agent loop - calls LLM, executes tools, continues until done
   *
   * @param threadId - Thread to run the loop for
   * @returns Final assistant message text
   */
  private async agentLoop(threadId: string): Promise<string> {
    let loopCount = 0;
    const MAX_LOOPS = 25; // Safety limit to prevent infinite loops

    while (loopCount < MAX_LOOPS) {
      if (this.cancelRequested) {
        throw new Error("Agent execution cancelled");
      }

      loopCount++;
      console.log(`[AgentRunner] Loop iteration ${loopCount}`);

      // Build conversation history
      console.log("[AgentRunner] Building messages...");
      const messages = await this.buildMessages(threadId);
      console.log(
        "[AgentRunner] Messages built:",
        JSON.stringify(messages, null, 2),
      );

      // Get available tools
      console.log("[AgentRunner] Getting available tools...");
      const tools = await getAvailableTools(this.db);
      console.log("[AgentRunner] Available tools:", tools.length);

      // Call LLM
      console.log("[AgentRunner] Calling LLM with model:", this.config.model);
      const response = await this.client.messages.create({
        model: this.config.model,
        max_tokens: this.config.maxTokens,
        system: this.config.systemPrompt,
        messages,
        tools: tools.length > 0 ? tools : undefined,
      });
      console.log(
        "[AgentRunner] LLM response received, stop_reason:",
        response.stop_reason,
      );

      // Check stop reason
      if (response.stop_reason === "end_turn") {
        // Agent is done, extract text response
        const textContent = response.content.find((c) => c.type === "text") as
          | TextBlock
          | undefined;
        const assistantMessage = textContent?.text || "";

        // Store assistant message
        const message = await createMessage({
          threadId,
          role: "assistant",
          content: assistantMessage,
        });

        // Publish message to all connected clients
        const connectedClients = this.config.streamManager
          .getConnectedEntities()
          .filter((e) => e.type === "client");
        for (const client of connectedClients) {
          this.config.streamManager.publish("client", client.id, {
            type: "message",
            message,
          });
        }
        console.log(
          "[AgentRunner] Published assistant message to",
          connectedClients.length,
          "clients",
        );

        return assistantMessage;
      }

      if (response.stop_reason === "tool_use") {
        // Process tool calls
        await this.processToolUses(threadId, response.content);

        // Continue loop to get next response
        continue;
      }

      // Max tokens or other stop reason
      if (response.stop_reason === "max_tokens") {
        throw new Error("Agent hit max tokens limit");
      }

      // Unknown stop reason
      throw new Error(`Unexpected stop reason: ${response.stop_reason}`);
    }

    throw new Error("Agent exceeded maximum loop iterations");
  }

  /**
   * Build message array for Anthropic API from thread history
   *
   * @param threadId - Thread to build messages from
   * @returns Array of messages in Anthropic format
   */
  private async buildMessages(threadId: string): Promise<MessageParam[]> {
    const messages = await listMessages(threadId);
    console.log(
      "[AgentRunner] Raw messages from DB:",
      messages.length,
      messages,
    );

    const result = messages.map((msg: Message) => ({
      role: msg.role as "user" | "assistant",
      content: msg.content,
    }));

    console.log("[AgentRunner] Mapped messages for LLM:", result.length);
    return result;
  }

  /**
   * Process tool use blocks from LLM response
   *
   * @param threadId - Thread context
   * @param content - Response content blocks
   */
  private async processToolUses(
    threadId: string,
    content: ContentBlock[],
  ): Promise<void> {
    const toolResults: any[] = [];

    // Store assistant message with tool uses
    const assistantContent = JSON.stringify(content);
    await createMessage({
      threadId,
      role: "assistant",
      content: assistantContent,
    });

    // Process each tool use
    for (const block of content) {
      if (block.type !== "tool_use") {
        continue;
      }

      const toolUse = block as ToolUseBlock;

      try {
        // Create tool call record
        const toolCall = await createToolCall({
          threadId,
          tool: toolUse.name,
          arguments: toolUse.input,
        });

        // Find worker for this tool
        const worker = await routeToolCall(this.db, toolUse.name);

        if (!worker) {
          // No worker available
          await updateToolCall(toolCall.id, {
            status: "failed",
            error: { message: `No worker available for tool: ${toolUse.name}` },
            completedAt: new Date(),
          });

          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            is_error: true,
            content: `No worker available for tool: ${toolUse.name}`,
          });
          continue;
        }

        // Update tool call with worker assignment
        await updateToolCall(toolCall.id, {
          workerId: worker.id,
          status: "running",
          startedAt: new Date(),
        });

        // Get tool definition for approval check
        const toolDef = getToolFromWorker(worker, toolUse.name);

        // Check if tool requires approval
        if (toolDef && this.config.approvalManager.needsApproval(toolDef)) {
          const approvalDecision =
            await this.config.approvalManager.requestApproval(
              toolCall,
              toolDef,
            );

          if (approvalDecision.decision !== "approved") {
            // Tool was denied or expired
            await updateToolCall(toolCall.id, {
              status: "failed",
              error: {
                code: "approval_denied",
                message: `Tool execution ${approvalDecision.decision}`,
              },
              completedAt: new Date(),
            });

            toolResults.push({
              type: "tool_result",
              tool_use_id: toolUse.id,
              is_error: true,
              content: `Tool execution ${approvalDecision.decision}`,
            });
            continue;
          }
        }

        // Emit tool.calling event to clients
        const callingEvent: ToolCallingEvent = {
          type: "tool.calling",
          callId: toolCall.id,
          tool: toolUse.name,
        };
        const connectedClients = this.config.streamManager
          .getConnectedEntities()
          .filter((e) => e.type === "client");
        for (const client of connectedClients) {
          this.config.streamManager.publish("client", client.id, callingEvent);
        }

        // Execute tool with retry logic
        const result = await this.executeToolWithRetry(
          worker.id,
          toolCall.id,
          toolUse.name,
          toolUse.input,
        );

        // Update tool call with result
        if (result.error) {
          await updateToolCall(toolCall.id, {
            status: "failed",
            error: result.error,
            completedAt: new Date(),
          });

          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            is_error: true,
            content: result.error.message,
          });

          // Emit tool.result event to clients
          const resultEvent: ClientToolResultEvent = {
            type: "tool.result",
            callId: toolCall.id,
            error: result.error,
          };
          for (const client of connectedClients) {
            this.config.streamManager.publish("client", client.id, resultEvent);
          }
        } else {
          await updateToolCall(toolCall.id, {
            status: "completed",
            result: result.result,
            completedAt: new Date(),
          });

          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: JSON.stringify(result.result),
          });

          // Emit tool.result event to clients
          const resultEvent: ClientToolResultEvent = {
            type: "tool.result",
            callId: toolCall.id,
            result: result.result,
          };
          for (const client of connectedClients) {
            this.config.streamManager.publish("client", client.id, resultEvent);
          }
        }
      } catch (error) {
        // Handle tool execution error
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          is_error: true,
          content: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    // Store tool results as user message for next iteration
    if (toolResults.length > 0) {
      await createMessage({
        threadId,
        role: "user",
        content: JSON.stringify(toolResults),
      });
    }
  }

  /**
   * Execute a tool call with retry logic for transient failures
   *
   * @param workerId - Worker ID to send command to
   * @param callId - Tool call ID
   * @param toolName - Tool name
   * @param toolArgs - Tool arguments
   * @returns Tool result or error
   */
  private async executeToolWithRetry(
    workerId: string,
    callId: string,
    toolName: string,
    toolArgs: unknown,
  ): Promise<ToolResultEvent> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await this.executeTool(workerId, callId, toolName, toolArgs);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Check if error is retryable
        if (!this.isRetryableError(lastError)) {
          // Non-retryable error, fail immediately
          return {
            type: "tool.result",
            callId,
            error: {
              code: "execution_failed",
              message: lastError.message,
            },
          };
        }

        // Retryable error, wait with exponential backoff
        if (attempt < this.config.maxRetries) {
          const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      }
    }

    // All retries failed
    return {
      type: "tool.result",
      callId,
      error: {
        code: "execution_failed",
        message: `Failed after ${this.config.maxRetries} attempts: ${lastError?.message}`,
      },
    };
  }

  /**
   * Execute a tool call on a worker
   *
   * @param workerId - Worker ID to send command to
   * @param callId - Tool call ID
   * @param toolName - Tool name
   * @param toolArgs - Tool arguments
   * @returns Promise that resolves with tool result
   */
  private async executeTool(
    workerId: string,
    callId: string,
    toolName: string,
    toolArgs: unknown,
  ): Promise<ToolResultEvent> {
    // Check for cancellation
    if (this.cancelRequested) {
      throw new Error("Agent execution cancelled");
    }

    // Send tool.call command to worker via StreamManager
    const command: ToolCallCommand = {
      type: "tool.call",
      callId,
      tool: toolName,
      arguments: toolArgs,
    };

    this.config.streamManager.publish("worker", workerId, command);

    // Wait for tool result with timeout
    return new Promise<ToolResultEvent>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingToolResults.delete(callId);
        reject(
          new Error(
            `Tool execution timeout after ${this.config.toolTimeoutMs}ms`,
          ),
        );
      }, this.config.toolTimeoutMs);

      this.pendingToolResults.set(callId, {
        resolve,
        reject,
        timeoutId,
      });
    });
  }

  /**
   * Check if an error is retryable
   *
   * @param error - Error to check
   * @returns True if the error is transient and should be retried
   */
  private isRetryableError(error: Error): boolean {
    const message = error.message.toLowerCase();

    // Timeout errors are retryable
    if (message.includes("timeout")) {
      return true;
    }

    // Network errors are retryable
    if (
      message.includes("network") ||
      message.includes("connection") ||
      message.includes("econnrefused") ||
      message.includes("enotfound")
    ) {
      return true;
    }

    // Worker not connected is retryable (worker might be restarting)
    if (message.includes("not connected")) {
      return true;
    }

    // Approval denied is not retryable
    if (message.includes("approval")) {
      return false;
    }

    // Cancellation is not retryable
    if (message.includes("cancel")) {
      return false;
    }

    // Default to non-retryable
    return false;
  }
}
