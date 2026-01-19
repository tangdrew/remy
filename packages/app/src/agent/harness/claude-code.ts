/**
 * Claude Code Harness Implementation
 *
 * Implements AgentHarness using @anthropic-ai/claude-agent-sdk
 */

import type {
	SDKAssistantMessage,
	SDKResultError,
	SDKResultMessage,
	SDKSystemMessage,
	SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import {
	createSdkMcpServer,
	query,
	tool,
} from "@anthropic-ai/claude-agent-sdk";
import type {
	AgentEvent,
	AgentHarness,
	AgentRunParams,
	HarnessCapabilities,
} from "./types";
import { jsonSchemaToZodRecord } from "./utils/schema";

/**
 * Claude Code harness using the official Anthropic SDK
 *
 * This harness provides a thin wrapper around the Claude Agent SDK,
 * translating SDK messages into AgentEvent types for the harness abstraction layer.
 */
export class ClaudeCodeHarness implements AgentHarness {
	/**
	 * Run an agent using the Claude Agent SDK
	 */
	async *run(params: AgentRunParams): AsyncIterable<AgentEvent> {
		const { prompt, systemPrompt, tools, maxSteps, onToolCall, sessionId } =
			params;

		// Built-in read-only tools that are always allowed
		const builtInTools = ["Read", "Glob", "Grep"];

		// Track tool call events for yielding
		const toolEvents: AgentEvent[] = [];

		// Track tool_use_id -> tool_name mappings for correlating results
		const toolNameMap = new Map<string, string>();

		// Create MCP server for custom tools if we have any
		const customToolNames = Object.keys(tools);
		let mcpServers:
			| Record<string, ReturnType<typeof createSdkMcpServer>>
			| undefined;

		if (customToolNames.length > 0) {
			console.log(
				`[claude-code-harness] Creating MCP server with ${customToolNames.length} custom tools`,
			);

			// Convert our tools to SDK MCP tool format
			const sdkTools = Object.entries(tools).map(([name, toolDef]) => {
				// Convert JSON Schema to Zod schema for the SDK
				const zodSchema = jsonSchemaToZodRecord(toolDef.parameters);

				return tool(name, toolDef.description, zodSchema, async (args) => {
					console.log(
						`[claude-code-harness] Executing tool ${name} with args:`,
						args,
					);

					// Track tool call event
					const toolCallId = `${name}-${Date.now()}`;
					toolEvents.push({
						type: "tool_call",
						toolCallId,
						toolName: name,
						arguments: args as Record<string, unknown>,
						timestamp: new Date(),
					});

					// Handle tool approval if callback provided
					if (onToolCall) {
						const decision = await onToolCall({
							id: toolCallId,
							toolName: name,
							arguments: args as Record<string, unknown>,
							timestamp: new Date(),
						});

						if (!decision.approved) {
							toolEvents.push({
								type: "tool_result",
								toolCallId,
								toolName: name,
								arguments: args as Record<string, unknown>,
								error: decision.reason || "Tool call rejected by user",
								timestamp: new Date(),
							});
							return {
								content: [
									{
										type: "text",
										text: `Error: ${decision.reason || "Tool call rejected"}`,
									},
								],
								isError: true,
							};
						}
					}

					try {
						const result = await toolDef.execute(
							args as Record<string, unknown>,
						);
						const resultStr =
							typeof result === "string" ? result : JSON.stringify(result);

						toolEvents.push({
							type: "tool_result",
							toolCallId,
							toolName: name,
							arguments: args as Record<string, unknown>,
							result,
							timestamp: new Date(),
						});

						return {
							content: [{ type: "text", text: resultStr }],
						};
					} catch (error) {
						const errorMsg =
							error instanceof Error ? error.message : String(error);
						toolEvents.push({
							type: "tool_result",
							toolCallId,
							toolName: name,
							arguments: args as Record<string, unknown>,
							error: errorMsg,
							timestamp: new Date(),
						});
						return {
							content: [{ type: "text", text: `Error: ${errorMsg}` }],
							isError: true,
						};
					}
				});
			});

			mcpServers = {
				"remy-tools": createSdkMcpServer({
					name: "remy-tools",
					version: "1.0.0",
					tools: sdkTools,
				}),
			};
		}

		// Build allowed tools list - built-ins + MCP tool names (prefixed with mcp__)
		const allowedTools = [...builtInTools];
		if (customToolNames.length > 0) {
			// MCP tools are accessed with prefix mcp__<server-name>__<tool-name>
			for (const name of customToolNames) {
				allowedTools.push(`mcp__remy-tools__${name}`);
			}
		}

		// Create abort controller for cleanup
		const abortController = new AbortController();

		try {
			console.log(
				`[claude-code-harness] Starting query with prompt: ${prompt.substring(0, 100)}...`,
			);
			console.log(
				`[claude-code-harness] Allowed tools: ${allowedTools.join(", ")}`,
			);
			console.log(
				`[claude-code-harness] System prompt length: ${systemPrompt?.length || 0}`,
			);

			// Validate prompt is not empty
			if (!prompt || prompt.trim().length === 0) {
				throw new Error("Empty prompt provided to Claude Code harness");
			}

			// Start the query - only include non-empty options
			const options: Parameters<typeof query>[0]["options"] = {
				allowedTools,
				// Use bypass mode since we handle permissions ourselves via onToolCall
				permissionMode: "bypassPermissions",
				maxTurns: maxSteps,
				abortController,
				// Use a clean working directory to avoid project context issues
				cwd: process.cwd(),
				// Don't load user/project settings to avoid context issues with CLAUDE.md etc
				settingSources: [],
			};

			// Register MCP servers for custom tools
			if (mcpServers) {
				options.mcpServers = mcpServers;
			}

			// If we have a session ID, we can try to continue it
			if (sessionId) {
				options.resume = sessionId;
			}

			// Pass system prompt only if non-empty
			if (systemPrompt && systemPrompt.trim().length > 0) {
				options.systemPrompt = systemPrompt;
			}

			const queryIterator = query({
				prompt,
				options,
			});

			// Track session ID from init message
			let currentSessionId: string | undefined = sessionId;

			// Iterate through SDK messages
			for await (const message of queryIterator) {
				// First yield any pending tool events
				while (toolEvents.length > 0) {
					yield toolEvents.shift()!;
				}

				console.log(
					`[claude-code-harness] Received message type: ${message.type}`,
					message.type === "system"
						? `subtype: ${(message as SDKSystemMessage).subtype}`
						: "",
					message.type === "result"
						? `subtype: ${(message as SDKResultMessage).subtype}, is_error: ${(message as SDKResultMessage).is_error}`
						: "",
				);

				// Handle system init message
				if (message.type === "system" && message.subtype === "init") {
					const systemMsg = message as SDKSystemMessage;
					currentSessionId = systemMsg.session_id;
					console.log(
						`[claude-code-harness] Session initialized: ${currentSessionId}`,
					);

					yield {
						type: "session_init",
						sessionId: currentSessionId,
						timestamp: new Date(),
					};
					continue;
				}

				// Handle assistant messages
				if (message.type === "assistant") {
					const assistantMsg = message as SDKAssistantMessage;

					// Check for errors (error is an error type string, not a message)
					if (assistantMsg.error) {
						const errorDetails = {
							errorType: assistantMsg.error,
							message: assistantMsg.message,
						};
						console.error(
							`[claude-code-harness] Assistant error:`,
							errorDetails,
						);
						yield {
							type: "error",
							error: `Assistant error: ${assistantMsg.error}`,
							details: errorDetails,
							timestamp: new Date(),
						};
						continue;
					}

					// Process content blocks
					const content = assistantMsg.message.content;
					for (const block of content) {
						if (block.type === "text") {
							yield {
								type: "text",
								content: block.text,
								timestamp: new Date(),
							};
						} else if (block.type === "tool_use") {
							// Yield tool_call event for built-in tools
							// MCP tools use format mcp__server__toolname, extract the actual name
							let toolName = block.name;
							const isCustomMcpTool = toolName.startsWith("mcp__remy-tools__");

							if (isCustomMcpTool) {
								// Custom MCP tool - extract name but don't yield (already yielded in handler)
								toolName = toolName.replace("mcp__remy-tools__", "");
								toolNameMap.set(block.id, toolName);
								continue;
							}

							// For other MCP tools (like mcp__xyz__name), extract the tool name
							if (toolName.startsWith("mcp__")) {
								const parts = toolName.split("__");
								if (parts.length >= 3) {
									toolName = parts.slice(2).join("__");
								}
							}

							// Store the mapping for correlating tool results later
							toolNameMap.set(block.id, toolName);

							yield {
								type: "tool_call",
								toolCallId: block.id,
								toolName,
								arguments: block.input as Record<string, unknown>,
								timestamp: new Date(),
							};
						}
					}
					continue;
				}

				// Handle user messages (contain tool results)
				if (message.type === "user") {
					const userMsg = message as SDKUserMessage;

					// User messages with tool_use_result contain the results of tool calls
					// The content contains tool_result blocks
					const content = userMsg.message.content;

					if (Array.isArray(content)) {
						for (const block of content) {
							if (
								typeof block === "object" &&
								block !== null &&
								"type" in block
							) {
								const typedBlock = block as {
									type: string;
									tool_use_id?: string;
									content?: unknown;
									is_error?: boolean;
								};
								if (
									typedBlock.type === "tool_result" &&
									typedBlock.tool_use_id
								) {
									// Skip results for custom MCP tools (already yielded in handler)
									const toolName = toolNameMap.get(typedBlock.tool_use_id);
									if (!toolName) {
										// Unknown tool, might be custom MCP tool already handled
										continue;
									}

									// Check if this is a custom tool that was already handled
									if (customToolNames.includes(toolName)) {
										continue;
									}

									// Found the matching tool result for a built-in tool
									const isError = typedBlock.is_error === true;
									yield {
										type: "tool_result",
										toolCallId: typedBlock.tool_use_id,
										toolName,
										result: isError ? undefined : typedBlock.content,
										error: isError ? String(typedBlock.content) : undefined,
										timestamp: new Date(),
									};
								}
							}
						}
					}
					continue;
				}

				// Handle result messages (completion)
				if (message.type === "result") {
					const resultMsg = message as SDKResultMessage;
					console.log(`[claude-code-harness] Result message:`, {
						subtype: resultMsg.subtype,
						is_error: resultMsg.is_error,
						num_turns: resultMsg.num_turns,
						duration_ms: resultMsg.duration_ms,
					});

					// Yield any remaining tool events
					while (toolEvents.length > 0) {
						yield toolEvents.shift()!;
					}

					// Check if it's an error result
					if (resultMsg.subtype !== "success") {
						const errorResult = resultMsg as SDKResultError;
						console.error(
							`[claude-code-harness] Error result:`,
							errorResult.errors,
						);
						yield {
							type: "error",
							error: `Execution error: ${resultMsg.subtype}${errorResult.errors?.length ? ` - ${errorResult.errors.join(", ")}` : ""}`,
							details: resultMsg,
							timestamp: new Date(),
						};
						yield {
							type: "done",
							reason: "error",
							timestamp: new Date(),
						};
					} else {
						// Success - determine stop reason
						let reason: "max_steps" | "stop" = "stop";
						if (maxSteps && resultMsg.num_turns >= maxSteps) {
							reason = "max_steps";
						}

						console.log(
							`[claude-code-harness] Query completed successfully after ${resultMsg.num_turns} turns`,
						);
						yield {
							type: "done",
							reason,
							timestamp: new Date(),
						};
					}
					continue;
				}

				// Handle stream events (partial messages)
				if (message.type === "stream_event") {
				}

				// Other message types (status, hooks, etc.) are ignored for now
			}

			// Yield any remaining tool events at the end
			while (toolEvents.length > 0) {
				yield toolEvents.shift()!;
			}
		} catch (error) {
			console.error(`[claude-code-harness] Query threw error:`, error);
			// Handle abort and other errors
			if (error instanceof Error && error.name === "AbortError") {
				yield {
					type: "done",
					reason: "stop",
					timestamp: new Date(),
				};
			} else {
				yield {
					type: "error",
					error: error instanceof Error ? error.message : String(error),
					details: error,
					timestamp: new Date(),
				};
				yield {
					type: "done",
					reason: "error",
					timestamp: new Date(),
				};
			}
		}
	}

	/**
	 * Get capabilities of this harness
	 */
	getCapabilities(): HarnessCapabilities {
		return {
			streaming: true,
			toolApproval: true,
			conversationHistory: true,
			sessions: true,
			maxSteps: undefined, // SDK handles this via maxTurns
			supportedTools: ["Read", "Glob", "Grep"], // Built-in tools
		};
	}
}
