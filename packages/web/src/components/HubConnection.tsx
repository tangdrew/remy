"use client";

/**
 * HubConnection - Headless component that manages SSE connection to hub
 *
 * This component establishes a real-time Server-Sent Events (SSE) connection
 * via the web server's /api/events proxy, which forwards to the hub.
 * Events are piped into LiveStore for reactive UI updates.
 *
 * IMPORTANT: This is a client-only component because it uses useStore from
 * LiveStore which requires StoreContext.Provider (only available on client).
 */

import { useHubEvents } from "@/hooks/useHubEvents";
import { clientConfig } from "@/lib/config";

/**
 * HubConnection component
 *
 * Renders nothing (headless), but manages the SSE connection lifecycle.
 * Place this inside LiveStoreProvider (not StoreProvider) since it needs
 * the store context.
 *
 * The connection goes through the web server's /api/events route which
 * proxies to the hub's SSE endpoint. This avoids CORS issues and allows
 * server-side config.
 *
 * @example
 * ```tsx
 * <LiveStoreProvider>
 *   <HubConnection />
 *   <App />
 * </LiveStoreProvider>
 * ```
 */
export function HubConnection() {
	// Connect to local /api/events which proxies to hub
	// Empty string for hubUrl means use relative URL from current origin
	// Always enabled since this component only renders inside LiveStoreProvider
	useHubEvents("", clientConfig.clientId, true);

	return null; // Headless component
}
