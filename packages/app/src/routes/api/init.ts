/**
 * Server Initialization Endpoint
 *
 * Triggers server-side initialization (schedule syncing, scheduler start).
 * Called automatically on startup by the dev script.
 */

import { createFileRoute } from "@tanstack/react-router";
import {
	ensureServerInitialized,
	getInitResult,
	isServerInitialized,
} from "@/server/init";

export const Route = createFileRoute("/api/init")({
	server: {
		handlers: {
			GET: async () => {
				const wasInitialized = isServerInitialized();

				// Trigger initialization if not already done
				await ensureServerInitialized();

				// Get init result for response
				const initResult = getInitResult();

				return Response.json({
					ok: true,
					initialized: true,
					wasAlreadyInitialized: wasInitialized,
					...initResult,
				});
			},
		},
	},
});
