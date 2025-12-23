/**
 * HubConnection - Headless component that manages SSE connection to hub
 *
 * This component establishes a real-time Server-Sent Events (SSE) connection
 * via the web server's /api/events proxy, which forwards to the hub.
 * Events are piped into LiveStore for reactive UI updates.
 *
 * It only connects once LiveStore is ready to prevent race conditions.
 */

import { useHubEvents } from "@/hooks/useHubEvents";
import { clientConfig } from "@/lib/config";
import { useLiveStoreReady } from "@/store";

/**
 * HubConnection component
 *
 * Renders nothing (headless), but manages the SSE connection lifecycle.
 * Place this inside StoreProvider in the root layout.
 *
 * The connection goes through the web server's /api/events route which
 * proxies to the hub's SSE endpoint. This avoids CORS issues and allows
 * server-side config.
 *
 * @example
 * ```tsx
 * <StoreProvider>
 *   <HubConnection />
 *   <App />
 * </StoreProvider>
 * ```
 */
export function HubConnection() {
	const isReady = useLiveStoreReady();

	// Connect to local /api/events which proxies to hub
	// Empty string for hubUrl means use relative URL from current origin
	useHubEvents("", clientConfig.clientId, isReady);

	return null; // Headless component
}
