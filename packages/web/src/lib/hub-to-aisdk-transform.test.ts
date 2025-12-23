/**
 * Tests for HubToAISDK Stream Transformer
 */

import type { ClientEvent } from "@remy/core/protocol";
import { beforeEach, describe, expect, it } from "vitest";
import {
	createHubToAISDKStream,
	HubToAISDKTransformer,
} from "./hub-to-aisdk-transform";

describe("HubToAISDKTransformer", () => {
	let transformer: HubToAISDKTransformer;

	beforeEach(() => {
		transformer = new HubToAISDKTransformer();
	});

	describe("Assistant Streaming", () => {
		it("should transform assistant.streaming.start to start + text-start", () => {
			const event: ClientEvent = {
				type: "assistant.streaming.start",
				threadId: "thread-123",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(2);
			expect(parts[0]).toMatchObject({
				type: "start",
			});
			expect(parts[0]).toHaveProperty("messageId");
			expect(parts[1]).toMatchObject({
				type: "text-start",
			});
			expect(parts[1]).toHaveProperty("id");
		});

		it("should transform assistant.streaming.delta to text-delta", () => {
			// Start stream first
			transformer.transform({
				type: "assistant.streaming.start",
				threadId: "thread-123",
			});

			const event: ClientEvent = {
				type: "assistant.streaming.delta",
				threadId: "thread-123",
				delta: "Hello ",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "text-delta",
				delta: "Hello ",
			});
			expect(parts[0]).toHaveProperty("id");
		});

		it("should transform assistant.streaming.end to text-end + finish", () => {
			// Start stream first
			transformer.transform({
				type: "assistant.streaming.start",
				threadId: "thread-123",
			});

			const event: ClientEvent = {
				type: "assistant.streaming.end",
				threadId: "thread-123",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(2);
			expect(parts[0]).toMatchObject({
				type: "text-end",
			});
			expect(parts[1]).toMatchObject({
				type: "finish",
				finishReason: "stop",
			});
		});

		it("should handle delta without start gracefully", () => {
			const event: ClientEvent = {
				type: "assistant.streaming.delta",
				threadId: "thread-123",
				delta: "orphan delta",
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});
	});

	describe("Tool Calls", () => {
		it("should transform tool.calling to tool-input-start + tool-input-available", () => {
			const event: ClientEvent = {
				type: "tool.calling",
				callId: "call-123",
				tool: "web_search",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(2);
			expect(parts[0]).toMatchObject({
				type: "tool-input-start",
				toolCallId: "call-123",
				toolName: "web_search",
			});
			expect(parts[1]).toMatchObject({
				type: "tool-input-available",
				toolCallId: "call-123",
				toolName: "web_search",
				input: {},
			});
		});

		it("should transform tool.result (success) to tool-output-available", () => {
			// Start tool call first
			transformer.transform({
				type: "tool.calling",
				callId: "call-123",
				tool: "web_search",
			});

			const event: ClientEvent = {
				type: "tool.result",
				callId: "call-123",
				result: { data: "search results" },
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "tool-output-available",
				toolCallId: "call-123",
				toolName: "web_search",
				output: { data: "search results" },
			});
		});

		it("should transform tool.result (error) to tool-output-error", () => {
			// Start tool call first
			transformer.transform({
				type: "tool.calling",
				callId: "call-123",
				tool: "web_search",
			});

			const event: ClientEvent = {
				type: "tool.result",
				callId: "call-123",
				error: {
					message: "Network error",
					code: "NETWORK_ERROR",
				},
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "tool-output-error",
				toolCallId: "call-123",
				toolName: "web_search",
				error: "Network error",
			});
		});

		it("should handle tool result without start gracefully", () => {
			const event: ClientEvent = {
				type: "tool.result",
				callId: "unknown-call",
				result: { data: "orphan result" },
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});
	});

	describe("Tool Approval", () => {
		it("should transform tool.approval.requested with approval metadata", () => {
			const event: ClientEvent = {
				type: "tool.approval.requested",
				threadId: "thread-123",
				toolCallId: "call-456",
				toolName: "file_write",
				input: { path: "/etc/passwd", content: "dangerous" },
				approval: {
					id: "approval-789",
					expiresAt: "2025-12-23T10:00:00Z",
				},
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(2);
			expect(parts[0]).toMatchObject({
				type: "tool-input-start",
				toolCallId: "call-456",
				toolName: "file_write",
			});
			expect(parts[1]).toMatchObject({
				type: "tool-input-available",
				toolCallId: "call-456",
				toolName: "file_write",
				input: { path: "/etc/passwd", content: "dangerous" },
				approval: {
					id: "approval-789",
					expiresAt: "2025-12-23T10:00:00Z",
				},
			});
		});
	});

	describe("Reasoning (Extended Thinking)", () => {
		it("should transform reasoning.start to reasoning-start", () => {
			const event: ClientEvent = {
				type: "reasoning.start",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "reasoning-start",
				id: "reasoning-abc",
			});
		});

		it("should transform reasoning.delta to reasoning-delta", () => {
			// Start reasoning first
			transformer.transform({
				type: "reasoning.start",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
			});

			const event: ClientEvent = {
				type: "reasoning.delta",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
				delta: "Thinking about...",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "reasoning-delta",
				id: "reasoning-abc",
				delta: "Thinking about...",
			});
		});

		it("should transform reasoning.end to reasoning-end", () => {
			// Start reasoning first
			transformer.transform({
				type: "reasoning.start",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
			});

			const event: ClientEvent = {
				type: "reasoning.end",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "reasoning-end",
				id: "reasoning-abc",
			});
		});

		it("should handle reasoning delta without start gracefully", () => {
			const event: ClientEvent = {
				type: "reasoning.delta",
				threadId: "thread-123",
				reasoningId: "reasoning-abc",
				delta: "orphan thinking",
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});
	});

	describe("Multi-Step Turns", () => {
		it("should transform step.start to start-step", () => {
			const event: ClientEvent = {
				type: "step.start",
				threadId: "thread-123",
				stepIndex: 0,
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "start-step",
				stepIndex: 0,
			});
		});

		it("should transform step.finish to finish-step", () => {
			const event: ClientEvent = {
				type: "step.finish",
				threadId: "thread-123",
				stepIndex: 0,
				finishReason: "tool-calls",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "finish-step",
				stepIndex: 0,
				finishReason: "tool-calls",
			});
		});
	});

	describe("Errors", () => {
		it("should transform error to error event", () => {
			const event: ClientEvent = {
				type: "error",
				message: "Something went wrong",
				threadId: "thread-123",
			};

			const parts = transformer.transform(event);

			expect(parts).toHaveLength(1);
			expect(parts[0]).toMatchObject({
				type: "error",
				error: "Something went wrong",
			});
		});
	});

	describe("Non-translated Events", () => {
		it("should return empty array for thread.created", () => {
			const event: ClientEvent = {
				type: "thread.created",
				thread: {
					id: "thread-123",
					title: "Test Thread",
					status: "active",
					source: "api",
					createdAt: "2025-12-23T00:00:00Z",
					updatedAt: "2025-12-23T00:00:00Z",
				},
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});

		it("should return empty array for thread.completed", () => {
			const event: ClientEvent = {
				type: "thread.completed",
				threadId: "thread-123",
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});

		it("should return empty array for message", () => {
			const event: ClientEvent = {
				type: "message",
				message: {
					id: "msg-123",
					threadId: "thread-123",
					role: "user",
					content: "Hello",
					createdAt: "2025-12-23T00:00:00Z",
				},
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});

		it("should return empty array for worker.status", () => {
			const event: ClientEvent = {
				type: "worker.status",
				workers: [],
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});

		it("should return empty array for tool.progress", () => {
			const event: ClientEvent = {
				type: "tool.progress",
				callId: "call-123",
				progress: 50,
				message: "Processing...",
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});

		it("should return empty array for approval.requested", () => {
			const event: ClientEvent = {
				type: "approval.requested",
				approval: {
					id: "approval-123",
					toolCallId: "call-123",
					toolName: "file_write",
					input: {},
					status: "pending",
					createdAt: "2025-12-23T00:00:00Z",
					expiresAt: "2025-12-23T01:00:00Z",
				},
			};

			const parts = transformer.transform(event);
			expect(parts).toHaveLength(0);
		});
	});

	describe("State Management", () => {
		it("should track message and text block IDs", () => {
			transformer.transform({
				type: "assistant.streaming.start",
				threadId: "thread-123",
			});

			const state = transformer.getState();
			expect(state.messageId).toBeTruthy();
			expect(state.textBlockId).toBeTruthy();
		});

		it("should reset state after streaming end", () => {
			transformer.transform({
				type: "assistant.streaming.start",
				threadId: "thread-123",
			});
			transformer.transform({
				type: "assistant.streaming.end",
				threadId: "thread-123",
			});

			const state = transformer.getState();
			expect(state.messageId).toBeNull();
			expect(state.textBlockId).toBeNull();
			expect(state.toolCallsInProgress).toHaveLength(0);
		});

		it("should track tool calls in progress", () => {
			transformer.transform({
				type: "tool.calling",
				callId: "call-123",
				tool: "web_search",
			});

			const state = transformer.getState();
			expect(state.toolCallsInProgress).toHaveLength(1);
			expect(state.toolCallsInProgress[0]).toEqual([
				"call-123",
				expect.any(Object),
			]);
		});

		it("should remove tool call after result", () => {
			transformer.transform({
				type: "tool.calling",
				callId: "call-123",
				tool: "web_search",
			});
			transformer.transform({
				type: "tool.result",
				callId: "call-123",
				result: {},
			});

			const state = transformer.getState();
			expect(state.toolCallsInProgress).toHaveLength(0);
		});
	});
});

describe("createHubToAISDKStream", () => {
	it("should transform a simple SSE stream", async () => {
		const encoder = new TextEncoder();
		const decoder = new TextDecoder();

		// Create mock Hub SSE stream
		const hubEvents = [
			'data: {"type":"assistant.streaming.start","threadId":"thread-123"}\n\n',
			'data: {"type":"assistant.streaming.delta","threadId":"thread-123","delta":"Hello"}\n\n',
			'data: {"type":"assistant.streaming.end","threadId":"thread-123"}\n\n',
		];

		const hubStream = new ReadableStream({
			start(controller) {
				for (const event of hubEvents) {
					controller.enqueue(encoder.encode(event));
				}
				controller.close();
			},
		});

		// Transform to AI SDK format
		const aiSDKStream = createHubToAISDKStream(hubStream);
		const reader = aiSDKStream.getReader();
		const chunks: string[] = [];

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(decoder.decode(value));
		}

		// Verify output format
		const output = chunks.join("");
		expect(output).toContain('data: {"type":"start"');
		expect(output).toContain('data: {"type":"text-start"');
		expect(output).toContain('data: {"type":"text-delta","id":');
		expect(output).toContain('data: {"type":"text-end"');
		expect(output).toContain('data: {"type":"finish"');
		expect(output).toContain("data: [DONE]\n\n");
	});

	it("should handle tool calls in stream", async () => {
		const encoder = new TextEncoder();
		const decoder = new TextDecoder();

		const hubEvents = [
			'data: {"type":"tool.calling","callId":"call-123","tool":"web_search"}\n\n',
			'data: {"type":"tool.result","callId":"call-123","result":{"data":"results"}}\n\n',
		];

		const hubStream = new ReadableStream({
			start(controller) {
				for (const event of hubEvents) {
					controller.enqueue(encoder.encode(event));
				}
				controller.close();
			},
		});

		const aiSDKStream = createHubToAISDKStream(hubStream);
		const reader = aiSDKStream.getReader();
		const chunks: string[] = [];

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(decoder.decode(value));
		}

		const output = chunks.join("");
		expect(output).toContain('data: {"type":"tool-input-start"');
		expect(output).toContain('data: {"type":"tool-input-available"');
		expect(output).toContain('data: {"type":"tool-output-available"');
		expect(output).toContain('"output":{"data":"results"}');
	});

	it("should handle reasoning in stream", async () => {
		const encoder = new TextEncoder();
		const decoder = new TextDecoder();

		const hubEvents = [
			'data: {"type":"reasoning.start","threadId":"thread-123","reasoningId":"reasoning-abc"}\n\n',
			'data: {"type":"reasoning.delta","threadId":"thread-123","reasoningId":"reasoning-abc","delta":"Thinking..."}\n\n',
			'data: {"type":"reasoning.end","threadId":"thread-123","reasoningId":"reasoning-abc"}\n\n',
		];

		const hubStream = new ReadableStream({
			start(controller) {
				for (const event of hubEvents) {
					controller.enqueue(encoder.encode(event));
				}
				controller.close();
			},
		});

		const aiSDKStream = createHubToAISDKStream(hubStream);
		const reader = aiSDKStream.getReader();
		const chunks: string[] = [];

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(decoder.decode(value));
		}

		const output = chunks.join("");
		expect(output).toContain('data: {"type":"reasoning-start"');
		expect(output).toContain('data: {"type":"reasoning-delta"');
		expect(output).toContain('"delta":"Thinking..."');
		expect(output).toContain('data: {"type":"reasoning-end"');
	});

	it("should skip non-translated events", async () => {
		const encoder = new TextEncoder();
		const decoder = new TextDecoder();

		const hubEvents = [
			'data: {"type":"thread.created","thread":{"id":"thread-123","title":"Test","status":"active","source":"api","createdAt":"2025-12-23T00:00:00Z","updatedAt":"2025-12-23T00:00:00Z"}}\n\n',
			'data: {"type":"assistant.streaming.start","threadId":"thread-123"}\n\n',
			'data: {"type":"worker.status","workers":[]}\n\n',
			'data: {"type":"assistant.streaming.delta","threadId":"thread-123","delta":"Hi"}\n\n',
			'data: {"type":"assistant.streaming.end","threadId":"thread-123"}\n\n',
		];

		const hubStream = new ReadableStream({
			start(controller) {
				for (const event of hubEvents) {
					controller.enqueue(encoder.encode(event));
				}
				controller.close();
			},
		});

		const aiSDKStream = createHubToAISDKStream(hubStream);
		const reader = aiSDKStream.getReader();
		const chunks: string[] = [];

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(decoder.decode(value));
		}

		const output = chunks.join("");
		// Should not contain thread.created or worker.status
		expect(output).not.toContain("thread.created");
		expect(output).not.toContain("worker.status");
		// Should contain streaming events
		expect(output).toContain('data: {"type":"start"');
		expect(output).toContain('data: {"type":"text-delta"');
	});
});
