import { createFileRoute } from "@tanstack/react-router";
import {
	AI_SDK_STREAM_HEADERS,
	createHubToAISDKStream,
} from "@/lib/hub-to-aisdk-transform";
import { serverConfig } from "@/lib/config";

export const Route = createFileRoute("/api/chat")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const body = await request.json();

				// Handle approval response
				if (body.toolApprovalResponse) {
					await fetch(`${serverConfig.hubUrl}/clients/${serverConfig.clientId}/commands`, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							type: "approval.resolve",
							approvalId: body.toolApprovalResponse.id,
							decision: body.toolApprovalResponse.approved
								? "approved"
								: "denied",
						}),
					});
					return new Response(null, { status: 204 });
				}

				// Send message and stream response
				// AI SDK sends messages in format: { messages: [{ role, parts: [{ type, text }] }] }
				// We also support legacy format: { threadId, content }
				const { threadId } = body;
				let content: string | undefined;
				
				// Extract content from AI SDK message format
				if (body.messages && Array.isArray(body.messages)) {
					const lastMessage = body.messages[body.messages.length - 1];
					if (lastMessage?.parts) {
						// AI SDK v6 format: parts array with text parts
						const textPart = lastMessage.parts.find((p: { type: string }) => p.type === "text");
						content = textPart?.text;
					} else if (lastMessage?.content) {
						// AI SDK v5 format: content string
						content = lastMessage.content;
					}
				} else {
					// Legacy format: direct content field
					content = body.content;
				}

				await fetch(`${serverConfig.hubUrl}/clients/${serverConfig.clientId}/commands`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ type: "message.send", threadId, content: content ?? "" }),
				});

				const hubSSE = await fetch(`${serverConfig.hubUrl}/clients/${serverConfig.clientId}/events`, {
					headers: { Accept: "text/event-stream" },
				});

				if (!hubSSE.body) {
					return new Response("No stream available", { status: 500 });
				}

				return new Response(createHubToAISDKStream(hubSSE.body), {
					headers: AI_SDK_STREAM_HEADERS,
				});
			},
		},
	},
});
