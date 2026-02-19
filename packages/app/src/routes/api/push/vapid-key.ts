/**
 * VAPID Key API Endpoint
 *
 * GET /api/push/vapid-key - Returns the VAPID public key for client-side push subscription
 */

import { createFileRoute } from "@tanstack/react-router";
import { getVapidPublicKey, isPushConfigured } from "@/services/push-notifications";

export const Route = createFileRoute("/api/push/vapid-key")({
	server: {
		handlers: {
			GET: async () => {
				if (!isPushConfigured()) {
					return Response.json(
						{ error: "Push notifications not configured" },
						{ status: 503 },
					);
				}

				return Response.json({
					vapidPublicKey: getVapidPublicKey(),
				});
			},
		},
	},
});
