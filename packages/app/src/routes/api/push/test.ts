/**
 * Push Test API Endpoint
 *
 * POST /api/push/test - Send a test notification to all subscribed devices
 */

import { createFileRoute } from "@tanstack/react-router";
import {
	sendPushNotification,
	isPushConfigured,
} from "@/services/push-notifications";

export const Route = createFileRoute("/api/push/test")({
	server: {
		handlers: {
			POST: async () => {
				if (!isPushConfigured()) {
					return Response.json(
						{ error: "Push notifications not configured" },
						{ status: 503 },
					);
				}

				try {
					const result = await sendPushNotification({
						title: "Remy Test",
						body: "Push notifications are working!",
						url: "/settings",
						tag: "test",
					});

					return Response.json({ ok: true, ...result });
				} catch (error) {
					console.error("[push] Error sending test notification:", error);
					return Response.json(
						{ error: "Failed to send test notification" },
						{ status: 500 },
					);
				}
			},
		},
	},
});
