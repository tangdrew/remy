/**
 * HubToAISDK Stream Transformer
 *
 * Transforms Remy Hub SSE events into AI SDK compatible stream format.
 * AI SDK expects:
 * - Header: `x-vercel-ai-ui-message-stream: v1`
 * - Data: `data: {"type":"text-delta",...}\n\n`
 * - End: `data: [DONE]\n\n`
 */

import type { ClientEvent } from "@remy/core/protocol";

/**
 * AI SDK stream part format
 */
export interface AISDKStreamPart {
	type: string;
	[key: string]: unknown;
}

/**
 * Transformer that converts Hub ClientEvent to AI SDK stream parts
 */
export class HubToAISDKTransformer {
	private messageId: string | null = null;
	private textBlockId: string | null = null;
	private reasoningBlockId: string | null = null;
	private stepIndex = 0;
	private toolCallsInProgress = new Map<
		string,
		{ name: string; blockId: string }
	>();

	/**
	 * Transform a Hub ClientEvent into AI SDK stream parts.
	 * Returns an array because some events map to multiple AI SDK events.
	 */
	transform(event: ClientEvent): AISDKStreamPart[] {
		switch (event.type) {
			// ====================================================================
			// Assistant Streaming
			// ====================================================================
			case "assistant.streaming.start":
				this.messageId = `msg_${event.threadId}_${Date.now()}`;
				this.textBlockId = `text_${Date.now()}`;
				return [
					{ type: "start", messageId: this.messageId },
					{ type: "text-start", id: this.textBlockId },
				];

			case "assistant.streaming.delta":
				if (!this.textBlockId) {
					console.warn("Received text delta without text-start");
					return [];
				}
				return [
					{
						type: "text-delta",
						id: this.textBlockId,
						delta: event.delta,
					},
				];

			case "assistant.streaming.end": {
				const endParts: AISDKStreamPart[] = [];
				if (this.textBlockId) {
					endParts.push({
						type: "text-end",
						id: this.textBlockId,
					});
				}
				endParts.push({
					type: "finish",
					finishReason: "stop",
				});
				this.reset();
				return endParts;
			}

			// ====================================================================
			// Tool Calls
			// ====================================================================
			case "tool.calling": {
				const blockId = `tool_${event.callId}_${Date.now()}`;
				this.toolCallsInProgress.set(event.callId, {
					name: event.tool,
					blockId,
				});
				return [
					{
						type: "tool-input-start",
						id: blockId,
						toolCallId: event.callId,
						toolName: event.tool,
					},
					{
						type: "tool-input-available",
						id: blockId,
						toolCallId: event.callId,
						toolName: event.tool,
						input: {},
					},
				];
			}

			case "tool.result": {
				const toolInfo = this.toolCallsInProgress.get(event.callId);
				if (!toolInfo) {
					console.warn(
						`Received tool result for unknown call: ${event.callId}`,
					);
					return [];
				}

				this.toolCallsInProgress.delete(event.callId);

				if (event.error) {
					return [
						{
							type: "tool-output-error",
							id: toolInfo.blockId,
							toolCallId: event.callId,
							toolName: toolInfo.name,
							error: event.error.message,
						},
					];
				}

				return [
					{
						type: "tool-output-available",
						id: toolInfo.blockId,
						toolCallId: event.callId,
						toolName: toolInfo.name,
						output: event.result,
					},
				];
			}

			// ====================================================================
			// Tool Approval (AI SDK compatible event)
			// ====================================================================
			case "tool.approval.requested": {
				const blockId = `tool_${event.toolCallId}_${Date.now()}`;
				this.toolCallsInProgress.set(event.toolCallId, {
					name: event.toolName,
					blockId,
				});
				return [
					{
						type: "tool-input-start",
						id: blockId,
						toolCallId: event.toolCallId,
						toolName: event.toolName,
					},
					{
						type: "tool-input-available",
						id: blockId,
						toolCallId: event.toolCallId,
						toolName: event.toolName,
						input: event.input,
						approval: {
							id: event.approval.id,
							expiresAt: event.approval.expiresAt,
						},
					},
				];
			}

			// ====================================================================
			// Reasoning (Extended Thinking)
			// ====================================================================
			case "reasoning.start":
				this.reasoningBlockId = event.reasoningId;
				return [
					{
						type: "reasoning-start",
						id: this.reasoningBlockId,
					},
				];

			case "reasoning.delta":
				if (!this.reasoningBlockId) {
					console.warn("Received reasoning delta without reasoning-start");
					return [];
				}
				return [
					{
						type: "reasoning-delta",
						id: this.reasoningBlockId,
						delta: event.delta,
					},
				];

			case "reasoning.end": {
				if (!this.reasoningBlockId) {
					console.warn("Received reasoning end without reasoning-start");
					return [];
				}
				const reasoningEndParts = [
					{
						type: "reasoning-end",
						id: this.reasoningBlockId,
					},
				];
				this.reasoningBlockId = null;
				return reasoningEndParts;
			}

			// ====================================================================
			// Multi-Step Turns
			// ====================================================================
			case "step.start":
				this.stepIndex = event.stepIndex;
				return [
					{
						type: "start-step",
						stepIndex: event.stepIndex,
					},
				];

			case "step.finish":
				return [
					{
						type: "finish-step",
						stepIndex: event.stepIndex,
						finishReason: event.finishReason,
					},
				];

			// ====================================================================
			// Errors
			// ====================================================================
			case "error":
				return [
					{
						type: "error",
						error: event.message,
					},
				];

			// ====================================================================
			// Events NOT translated (handled by LiveStore via /api/events)
			// ====================================================================
			case "thread.created":
			case "thread.completed":
			case "thread.cancelled":
			case "thread.subscribed":
			case "thread.unsubscribed":
			case "message":
			case "worker.status":
			case "tool.progress":
			case "approval.requested":
			case "source.url":
			case "source.document":
				// These go to LiveStore, not the chat stream
				return [];

		default: {
			// Handle unknown event types gracefully (e.g., "connected", "ping" from hub)
			// These are SSE control events, not ClientEvents
			console.log("Unknown event type:", (event as { type: string }).type);
			return [];
		}
		}
	}

	/**
	 * Reset internal state (called at end of stream)
	 */
	private reset(): void {
		this.messageId = null;
		this.textBlockId = null;
		this.reasoningBlockId = null;
		this.stepIndex = 0;
		this.toolCallsInProgress.clear();
	}

	/**
	 * Get current state (useful for debugging)
	 */
	getState() {
		return {
			messageId: this.messageId,
			textBlockId: this.textBlockId,
			reasoningBlockId: this.reasoningBlockId,
			stepIndex: this.stepIndex,
			toolCallsInProgress: Array.from(this.toolCallsInProgress.entries()),
		};
	}
}

/**
 * SSE parser for Hub events
 */
class SSEParser {
	private buffer = "";

	/**
	 * Parse chunk of SSE data into events
	 */
	parse(chunk: string): ClientEvent[] {
		this.buffer += chunk;
		const events: ClientEvent[] = [];
		const lines = this.buffer.split("\n");

		// Keep last incomplete line in buffer
		this.buffer = lines.pop() || "";

		let currentEvent: Partial<{ event: string; data: string }> = {};

		for (const line of lines) {
			if (line.startsWith("event:")) {
				currentEvent.event = line.slice(6).trim();
			} else if (line.startsWith("data:")) {
				currentEvent.data = line.slice(5).trim();
			} else if (line === "") {
				// Empty line marks end of event
				if (currentEvent.data) {
					try {
						const parsed = JSON.parse(currentEvent.data) as ClientEvent;
						events.push(parsed);
					} catch (error) {
						console.error(
							"Failed to parse SSE event:",
							error,
							currentEvent.data,
						);
					}
				}
				currentEvent = {};
			}
		}

		return events;
	}

	/**
	 * Flush remaining buffer
	 */
	flush(): ClientEvent[] {
		if (this.buffer.trim()) {
			try {
				const parsed = JSON.parse(this.buffer) as ClientEvent;
				this.buffer = "";
				return [parsed];
			} catch (error) {
				console.error("Failed to parse remaining SSE data:", error);
				this.buffer = "";
			}
		}
		return [];
	}
}

/**
 * Create a TransformStream that converts Hub SSE to AI SDK stream format
 */
export function createHubToAISDKStream(
	hubStream: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
	const transformer = new HubToAISDKTransformer();
	const sseParser = new SSEParser();
	const encoder = new TextEncoder();
	const decoder = new TextDecoder();

	let controllerClosed = false;

	return new ReadableStream<Uint8Array>({
		async start(controller) {
			const reader = hubStream.getReader();

			try {
				while (true) {
					const { done, value } = await reader.read();

					if (done) {
						// Flush any remaining data
						const remaining = sseParser.flush();
						for (const event of remaining) {
							const parts = transformer.transform(event);
							for (const part of parts) {
								const encoded = encoder.encode(
									`data: ${JSON.stringify(part)}\n\n`,
								);
								controller.enqueue(encoded);
							}
						}

						// Send [DONE] marker
						controller.enqueue(encoder.encode("data: [DONE]\n\n"));
						controller.close();
						controllerClosed = true;
						break;
					}

					// Parse SSE chunk
					const chunk = decoder.decode(value, { stream: true });
					const events = sseParser.parse(chunk);

					// Transform each event to AI SDK format
					for (const event of events) {
						const parts = transformer.transform(event);
						for (const part of parts) {
							const encoded = encoder.encode(
								`data: ${JSON.stringify(part)}\n\n`,
							);
							controller.enqueue(encoded);
						}
					}
				}
			} catch (error) {
				console.error("Stream error:", error);
				if (!controllerClosed) {
					controller.error(error);
				}
			} finally {
				reader.releaseLock();
			}
		},
	});
}

/**
 * Response headers for AI SDK stream
 */
export const AI_SDK_STREAM_HEADERS = {
	"Content-Type": "text/event-stream",
	"Cache-Control": "no-cache",
	Connection: "keep-alive",
	"x-vercel-ai-ui-message-stream": "v1",
} as const;
