import { createFileRoute } from "@tanstack/react-router";
import {
	AI_SDK_STREAM_HEADERS,
	createHubToAISDKStream,
} from "~/lib/hub-to-aisdk-transform";

const HUB_URL = process.env.REMY_HUB_URL || "http://localhost:3000";
const CLIENT_ID = process.env.REMY_CLIENT_ID || "web-client";

export const Route = createFileRoute("/api/chat")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const body = await request.json();

				// Handle approval response
				if (body.toolApprovalResponse) {
					await fetch(`${HUB_URL}/clients/${CLIENT_ID}/commands`, {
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
				const { threadId, content } = body;
				await fetch(`${HUB_URL}/clients/${CLIENT_ID}/commands`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ type: "message.send", threadId, content }),
				});

				const hubSSE = await fetch(`${HUB_URL}/clients/${CLIENT_ID}/events`, {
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
