/**
 * Zero Initialization Component
 *
 * Following ztunes patterns for Zero + TanStack Start integration:
 * - Creates Zero instance with proper configuration
 * - Updates router context so loaders can access Zero for preloading
 * - Handles data preloading at app startup
 * - Manages auth context (prepared for future auth integration)
 *
 * @see https://github.com/rocicorp/ztunes
 */

import { Zero } from "@rocicorp/zero";
import { ZeroProvider } from "@rocicorp/zero/react";
import { useRouter } from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";

import { schema } from "../../../hub/src/db/zero-schema.generated";
import { queries, type ZeroContext } from "../../../hub/src/db/zero-queries";
import { mutators } from "../../../hub/src/db/zero-mutators";

// Get the Zero cache URL from environment variable
const ZERO_CACHE_URL =
	import.meta.env.VITE_ZERO_CACHE_URL || "http://localhost:4848";

// Optional log level for debugging
// Valid values: 'error' | 'info' | 'debug'
const LOG_LEVEL = import.meta.env.VITE_ZERO_LOG_LEVEL as
	| "error"
	| "info"
	| "debug"
	| undefined;

/**
 * ZeroInit component - initializes Zero and integrates with TanStack Router
 *
 * This component:
 * 1. Creates the Zero instance with schema, mutators, and auth context
 * 2. Updates the router context with the Zero instance (for loader preloading)
 * 3. Invalidates the router to trigger initial data loading
 * 4. Preloads commonly needed data for instant navigation
 */
export function ZeroInit({ children }: { children: ReactNode }) {
	const router = useRouter();

	// Future: Get user session from auth provider
	// const session = authClient.useSession();
	// const context = session.data ? { userID: session.data.user.id } : undefined;
	// const userID = session.data?.user.id ?? 'anon';

	// For now, use a default context until we add auth
	const context: ZeroContext = {
		userID: "app-client",
	};
	const userID = context.userID;

	/**
	 * Init callback - called when Zero is ready
	 * Updates router context and triggers preloading
	 */
	const init = useCallback(
		// biome-ignore lint/suspicious/noExplicitAny: Zero's complex generics
		(zero: Zero<any, any>) => {
			// Update router context with Zero instance
			// This allows route loaders to access Zero for preloading
			router.update({
				context: {
					...router.options.context,
					zero,
				},
			});

			// Invalidate router to trigger loaders with the new Zero context
			router.invalidate();

			// Preload commonly needed data
			preload(zero);
		},
		[router],
	);

	return (
		<ZeroProvider
			schema={schema}
			userID={userID}
			context={context}
			server={ZERO_CACHE_URL}
			mutators={mutators}
			init={init}
			logLevel={LOG_LEVEL}
		>
			{children}
		</ZeroProvider>
	);
}

/**
 * Preload commonly needed data at app startup
 *
 * Following ztunes patterns:
 * - Delay preload slightly to avoid blocking initial UI render
 * - Preload data users are most likely to need (recent threads, active tasks)
 * - Use TTL to keep preloaded data in cache
 *
 * The goal is for every user interaction to be instant.
 * We preload what users most likely need within one click.
 */
// biome-ignore lint/suspicious/noExplicitAny: Zero's complex generics
function preload(zero: Zero<any, any>) {
	// Delay preload to avoid blocking UI on first render
	// This data isn't needed for initial display
	setTimeout(() => {
		// Preload recent threads - users will likely browse these
		zero.preload(queries.threads.all(), { ttl: "5m" });

		// Preload active tasks - commonly accessed
		zero.preload(queries.tasks.active(), { ttl: "5m" });

		// Preload enabled habits - for habit tracking
		zero.preload(queries.habits.enabled(), { ttl: "5m" });
	}, 1_000);
}

// Re-export types for convenience
export type { ZeroContext };
