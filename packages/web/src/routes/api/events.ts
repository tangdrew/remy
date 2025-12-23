import { createFileRoute } from "@tanstack/react-router";

const HUB_URL = process.env.REMY_HUB_URL || "http://localhost:3000";
const CLIENT_ID = process.env.REMY_CLIENT_ID || "web-client";

export const Route = createFileRoute("/api/events")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const url = new URL(request.url);
				const clientId = url.searchParams.get("clientId") || CLIENT_ID;

				const hubSSE = await fetch(`${HUB_URL}/clients/${clientId}/events`, {
					headers: { Accept: "text/event-stream" },
				});

				return new Response(hubSSE.body, {
					headers: {
						"Content-Type": "text/event-stream",
						"Cache-Control": "no-cache",
						Connection: "keep-alive",
					},
				});
			},
		},
	},
});
