/**
 * Message Stream Endpoint
 *
 * GET /api/messages/:messageId/stream
 *
 * Server-Sent Events (SSE) endpoint for streaming message parts.
 *
 * Behavior:
 * - If message is already completed, returns all parts as SSE events immediately
 * - If message is still streaming, subscribes to streamingManager for real-time updates
 * - Handles catchup data for late-joining clients
 *
 * Events:
 * - part: New part added (with part info)
 * - delta: Content delta for a part (streaming text)
 * - part_done: Part completed
 * - complete: Message stream completed
 * - error: Error occurred
 */

import { createFileRoute } from "@tanstack/react-router";
import { getMessageParts } from "@/db/queries/message-parts";
import { getMessageWithStatus } from "@/db/queries/messages";
import type { PartInfo, StreamSubscriber } from "@/streaming/manager";
import { streamingManager } from "@/streaming/manager";

export const Route = createFileRoute("/api/messages/$messageId/stream")({
	ssr: false,
	server: {
		handlers: {
			GET: async ({ params }: { params: { messageId: string } }) => {
				try {
					const { messageId } = params;

					console.log(
						`[message.stream] Client connecting to stream for ${messageId}`,
					);

					// Check if message exists and get its status
					const message = await getMessageWithStatus(messageId);
					if (!message) {
						return Response.json(
							{ error: "Message not found" },
							{ status: 404 },
						);
					}

					// If message is already completed or interrupted, return all parts immediately
					if (message.status === "completed" || message.status === "interrupted") {
						console.log(
							`[message.stream] Message ${messageId} already completed, sending all parts`,
						);

						const parts = await getMessageParts(messageId);

						return new Response(
							new ReadableStream({
								async start(controller) {
									const encoder = new TextEncoder();

									// Send all parts
									for (const part of parts) {
										const partData = {
											index: part.part_index,
											type: part.type,
											status: part.status,
											content: part.content,
											tool_name: part.tool_name,
											tool_call_id: part.tool_call_id,
											tool_arguments: part.tool_arguments,
											tool_result: part.tool_result,
											tool_error: part.tool_error,
										};
										controller.enqueue(
											encoder.encode(
												`event: part\ndata: ${JSON.stringify(partData)}\n\n`,
											),
										);
									}

									// Send complete event
									controller.enqueue(
										encoder.encode(`event: complete\ndata: {}\n\n`),
									);
									controller.close();
								},
							}),
							{
								headers: {
									"Content-Type": "text/event-stream",
									"Cache-Control": "no-cache",
									Connection: "keep-alive",
								},
							},
						);
					}

					// For streaming messages, subscribe to real-time updates
					console.log(
						`[message.stream] Message ${messageId} is streaming, subscribing`,
					);

					return new Response(
						new ReadableStream({
							start(controller) {
								const encoder = new TextEncoder();

								// Create subscriber that sends SSE events
								const subscriber: StreamSubscriber = {
									sendPart: (index: number, part: PartInfo) => {
										const partData = { index, ...part };
										controller.enqueue(
											encoder.encode(
												`event: part\ndata: ${JSON.stringify(partData)}\n\n`,
											),
										);
									},
									sendDelta: (index: number, delta: string) => {
										const deltaData = { index, delta };
										controller.enqueue(
											encoder.encode(
												`event: delta\ndata: ${JSON.stringify(deltaData)}\n\n`,
											),
										);
									},
									sendPartDone: (index: number) => {
										const doneData = { index };
										controller.enqueue(
											encoder.encode(
												`event: part_done\ndata: ${JSON.stringify(doneData)}\n\n`,
											),
										);
									},
									sendComplete: () => {
										controller.enqueue(
											encoder.encode(`event: complete\ndata: {}\n\n`),
										);
										controller.close();
									},
									sendError: (message: string) => {
										const errorData = { message };
										controller.enqueue(
											encoder.encode(
												`event: error\ndata: ${JSON.stringify(errorData)}\n\n`,
											),
										);
										controller.close();
									},
								};

								// Subscribe to streaming manager and get catchup data
								const catchup = streamingManager.subscribe(
									messageId,
									subscriber,
								);

								// Send catchup data for late-joining clients
								for (const [index, partState] of catchup.parts) {
									// Send part info
									subscriber.sendPart(index, partState.info);

									// Send accumulated content as single delta
									if (partState.content) {
										subscriber.sendDelta(index, partState.content);
									}

									// Send part_done if already complete
									if (partState.complete) {
										subscriber.sendPartDone(index);
									}
								}

								// If stream was already complete, send complete event
								if (catchup.complete) {
									if (catchup.error) {
										subscriber.sendError(catchup.error);
									} else {
										subscriber.sendComplete();
									}
								}

								// Note: Cleanup happens when the client disconnects
								// (ReadableStream automatically calls cancel)
							},
							cancel() {
								console.log(
									`[message.stream] Client disconnected from stream ${messageId}`,
								);
								// Unsubscribe would go here if needed
								// For now, streamingManager handles cleanup via timeout
							},
						}),
						{
							headers: {
								"Content-Type": "text/event-stream",
								"Cache-Control": "no-cache",
								Connection: "keep-alive",
							},
						},
					);
				} catch (error) {
					console.error("[message.stream] Error:", error);
					return Response.json(
						{
							error: "Failed to stream message",
							message: error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
