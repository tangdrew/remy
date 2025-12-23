import { createFileRoute } from "@tanstack/react-router";
import { serverConfig } from "@/lib/config";

export const Route = createFileRoute("/api/events")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const url = new URL(request.url);
				const clientId = url.searchParams.get("clientId") || serverConfig.clientId;

				const hubSSE = await fetch(`${serverConfig.hubUrl}/clients/${clientId}/events`, {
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
