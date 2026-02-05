/**
 * Claude Code Harness Implementation
 *
 * Implements AgentHarness using @anthropic-ai/claude-agent-sdk
 */

import type {
	SDKAssistantMessage,
	SDKPartialAssistantMessage,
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
		const builtInTools = ["Read", "Glob", "Grep", "WebSearch", "WebFetch"];

		// Track tool_use_id -> tool_name mappings for correlating results
		const toolNameMap = new Map<string, string>();

		// Track content blocks that have been streamed via stream_event
		// to avoid duplicating text in the final assistant message
		const streamedContentBlocks = new Set<number>();

		// Track content blocks that are thinking/reasoning blocks
		const thinkingContentBlocks = new Set<number>();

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
			// NOTE: We do NOT create tool_call/tool_result events here.
			// The SDK sends assistant messages with tool_use blocks and user messages with tool_result blocks.
			// We yield events from those messages (see lines 300-380) to avoid duplicate tool call records.
			const sdkTools = Object.entries(tools).map(([name, toolDef]) => {
				// Convert JSON Schema to Zod record for the SDK
				// The SDK's tool() function expects a Zod record (object mapping names to schemas)
				const zodRecord = jsonSchemaToZodRecord(toolDef.parameters);

				return tool(name, toolDef.description, zodRecord, async (args) => {
					// Handle tool approval if callback provided
					// Note: We use a placeholder ID here since the real ID comes from the SDK's tool_use block
					if (onToolCall) {
						const decision = await onToolCall({
							id: `${name}-approval-${Date.now()}`,
							toolName: name,
							arguments: args as Record<string, unknown>,
							timestamp: new Date(),
						});

						if (!decision.approved) {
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

						return {
							content: [{ type: "text", text: resultStr }],
						};
					} catch (error) {
						const errorMsg =
							error instanceof Error ? error.message : String(error);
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
			const claudeExecutablePath =
				process.env.CLAUDE_CODE_EXECUTABLE ||
				`${process.env.HOME}/.claude/local/claude`;
			console.log(
				`[claude-code-harness] Starting query with prompt: ${prompt.substring(0, 100)}...`,
			);
			console.log(
				`[claude-code-harness] Claude executable: ${claudeExecutablePath}`,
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
				// Use the system Claude Code executable to leverage existing Max subscription auth
				// This ensures the SDK uses the user's authenticated Claude CLI
				pathToClaudeCodeExecutable:
					process.env.CLAUDE_CODE_EXECUTABLE ||
					`${process.env.HOME}/.claude/local/claude`,
				// Enable streaming events for real-time text updates
				includePartialMessages: true,
				// Capture stderr for debugging
				stderr: (data: string) => {
					console.log(`[claude-code-harness] stderr: ${data}`);
				},
			};

			// Register MCP servers for custom tools
			if (mcpServers) {
				options.mcpServers = mcpServers;
			}

			// If we have a session ID, resume the existing session for conversation continuity
			if (sessionId) {
				console.log(
					`[claude-code-harness] Resuming session: ${sessionId}`,
				);
				options.resume = sessionId;
			} else {
				console.log(
					`[claude-code-harness] Starting new session (no session ID provided)`,
				);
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
					for (let blockIndex = 0; blockIndex < content.length; blockIndex++) {
						const block = content[blockIndex];
						if (block.type === "thinking") {
							// Skip thinking blocks that were already streamed via stream_event
							if (streamedContentBlocks.has(blockIndex)) {
								continue;
							}
							yield {
								type: "reasoning",
								content: (block as { thinking: string }).thinking,
								timestamp: new Date(),
							};
						} else if (block.type === "text") {
							// Skip text blocks that were already streamed via stream_event
							// to avoid duplicating text in the UI
							if (streamedContentBlocks.has(blockIndex)) {
								continue;
							}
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
								// Custom MCP tool - extract name and let it fall through to yield
								// The SDK's MCP handler may not reliably call our tool handler,
								// so we yield the tool_call event here with block.input as arguments
								toolName = toolName.replace("mcp__remy-tools__", "");
								toolNameMap.set(block.id, toolName);
								// Fall through to yield below - don't skip!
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
					// Clear streamed blocks after processing assistant message
					// The next turn will have fresh content
					streamedContentBlocks.clear();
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
									const toolName = toolNameMap.get(typedBlock.tool_use_id);
									if (!toolName) {
										// Unknown tool - skip
										continue;
									}

									// Yield tool_result for ALL tools including custom MCP tools
									// The SDK handles execution, we just need to yield the events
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

					// Check if it's an error result
					if (resultMsg.subtype !== "success") {
						const errorResult = resultMsg as SDKResultError;
						console.log(
							`[claude-code-harness] Result with subtype:`,
							resultMsg.subtype,
							errorResult.errors,
						);

						// Handle limit errors gracefully - emit a text message and let user continue
						if (resultMsg.subtype === "error_max_turns") {
							yield {
								type: "text",
								content: `\n\n---\n\n**Reached turn limit** (${resultMsg.num_turns} turns). I've made progress but haven't fully completed the task. You can send another message to continue where I left off.`,
								timestamp: new Date(),
							};
							yield {
								type: "done",
								reason: "max_steps",
								timestamp: new Date(),
							};
						} else {
							// Other errors are actual errors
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
						}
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

				// Handle stream events (partial messages) for real-time streaming
				if (message.type === "stream_event") {
					const streamMsg = message as SDKPartialAssistantMessage;
					const event = streamMsg.event;

					// Handle content_block_start for thinking blocks
					if (event.type === "content_block_start") {
						const contentBlock = (event as unknown as { content_block?: { type: string } }).content_block;
						const index = (event as unknown as { index?: number }).index;
						if (contentBlock?.type === "thinking" && index !== undefined) {
							thinkingContentBlocks.add(index);
							streamedContentBlocks.add(index);
						}
					}

					// Handle content_block_delta events for streaming text and thinking
					if (event.type === "content_block_delta") {
						const delta = event.delta;
						const index = event.index;
						// Check for thinking_delta (streaming reasoning content)
						if ("type" in delta && delta.type === "thinking_delta" && "thinking" in delta) {
							streamedContentBlocks.add(index);
							thinkingContentBlocks.add(index);
							yield {
								type: "reasoning",
								content: (delta as { thinking: string }).thinking,
								timestamp: new Date(),
							};
						}
						// Check for text_delta (streaming text content)
						else if ("type" in delta && delta.type === "text_delta" && "text" in delta) {
							// Mark this content block as streamed so we don't duplicate it
							// when the assistant message arrives
							streamedContentBlocks.add(index);
							yield {
								type: "text",
								content: delta.text as string,
								timestamp: new Date(),
							};
						}
						// input_json_delta for tool arguments is handled by tool_use blocks
						// when they complete, so we don't need to stream those
					}
					continue;
				}

				// Other message types (status, hooks, etc.) are ignored for now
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
