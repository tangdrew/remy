/**
 * Thread Fork Endpoint
 *
 * POST /api/threads/:threadId/fork
 *
 * Creates a new thread by forking an existing conversation at a specific message.
 * Copies all messages up to (and including) the specified message to a new thread.
 *
 * Body:
 * - atMessageId: string - Fork at this message (inclusive)
 * - title?: string - Optional title for the new thread
 *
 * Returns the new thread ID.
 */

import { createFileRoute } from "@tanstack/react-router";
import { asc, eq, lte, and } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads, messages, messageParts } from "@/db/schema";

export const Route = createFileRoute("/api/threads/$threadId/fork")({
	ssr: false,
	server: {
		handlers: {
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: { threadId: string };
			}) => {
				try {
					const { threadId } = params;
					const body = await request.json();
					const { atMessageId, title } = body as {
						atMessageId: string;
						title?: string;
					};

					if (!atMessageId) {
						return Response.json(
							{ error: "atMessageId is required" },
							{ status: 400 },
						);
					}

					const db = getDb();

					// Get the source thread
					const [sourceThread] = await db
						.select()
						.from(threads)
						.where(eq(threads.id, threadId))
						.limit(1);

					if (!sourceThread) {
						return Response.json(
							{ error: "Thread not found" },
							{ status: 404 },
						);
					}

					// Get the target message to find its timestamp
					const [targetMessage] = await db
						.select()
						.from(messages)
						.where(eq(messages.id, atMessageId))
						.limit(1);

					if (!targetMessage) {
						return Response.json(
							{ error: "Message not found" },
							{ status: 404 },
						);
					}

					// Get all messages up to and including the target message
					const sourceMessages = await db
						.select()
						.from(messages)
						.where(
							and(
								eq(messages.thread_id, threadId),
								lte(messages.created_at, targetMessage.created_at),
							),
						)
						.orderBy(asc(messages.created_at));

					// Create new thread
					const now = new Date().toISOString();
					const newThreadId = `thread_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

					await db.insert(threads).values({
						id: newThreadId,
						title:
							title ||
							(sourceThread.title
								? `Fork: ${sourceThread.title}`
								: null),
						status: "active",
						source_type: sourceThread.source_type,
						source_id: sourceThread.source_id,
						tool_config: sourceThread.tool_config,
						task_id: sourceThread.task_id,
						forked_from_thread_id: threadId,
						forked_at_message_id: atMessageId,
						created_at: now,
						updated_at: now,
					});

					// Copy messages and their parts to the new thread
					for (const msg of sourceMessages) {
						const newMsgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

						await db.insert(messages).values({
							id: newMsgId,
							thread_id: newThreadId,
							role: msg.role,
							content: msg.content,
							status: msg.status,
							error: msg.error,
							created_at: msg.created_at,
						});

						// Copy message parts
						const parts = await db
							.select()
							.from(messageParts)
							.where(eq(messageParts.message_id, msg.id))
							.orderBy(asc(messageParts.part_index));

						for (const part of parts) {
							const newPartId = `part_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

							await db.insert(messageParts).values({
								id: newPartId,
								message_id: newMsgId,
								part_index: part.part_index,
								type: part.type,
								status: part.status,
								content: part.content,
								tool_call_id: part.tool_call_id,
								tool_name: part.tool_name,
								tool_arguments: part.tool_arguments,
								tool_result: part.tool_result,
								tool_error: part.tool_error,
								worker_id: part.worker_id,
								started_at: part.started_at,
								completed_at: part.completed_at,
								created_at: part.created_at,
							});
						}
					}

					console.log(
						`[thread.fork] Forked thread ${threadId} at message ${atMessageId} -> ${newThreadId} (${sourceMessages.length} messages copied)`,
					);

					return Response.json({
						ok: true,
						threadId: newThreadId,
						messagesCopied: sourceMessages.length,
					});
				} catch (error) {
					console.error("[thread.fork] Error:", error);
					return Response.json(
						{
							error: "Failed to fork thread",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
