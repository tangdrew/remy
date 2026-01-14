/**
 * Configuration for hub client connection
 * Reads from Vite environment variables with fallbacks
 */

export interface HubConfig {
	hubUrl: string;
	clientId: string;
}

/**
 * Get hub configuration from environment variables
 * Uses VITE_ prefixed vars for client-side access
 */
export function getHubConfig(): HubConfig {
	return {
		hubUrl: import.meta.env.VITE_HUB_URL || "http://localhost:7430",
		clientId: import.meta.env.VITE_CLIENT_ID || "app-client",
	};
}
