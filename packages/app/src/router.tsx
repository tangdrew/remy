import { createRouter } from "@tanstack/react-router";
import type { Zero } from "@rocicorp/zero";

// Import the generated route tree
import { routeTree } from "./routeTree.gen";

/**
 * Router context type
 * Zero is passed through context so route loaders can preload data
 * 
 * We use Zero<any, any> to avoid complex type inference issues.
 * Type safety is maintained via the useZero() hook which is properly typed.
 */
export interface RouterContext {
	// biome-ignore lint/suspicious/noExplicitAny: Zero's complex type generics cause inference issues
	zero: Zero<any, any>;
}

/**
 * Create a new router instance
 * 
 * Following ztunes patterns:
 * - Zero is passed through context for loader access
 * - defaultPreload: 'viewport' enables preloading on hover
 * - staleTime/gcTime of 0 lets Zero handle its own caching
 */
export const getRouter = () => {
	const router = createRouter({
		routeTree,
		scrollRestoration: true,
		// Preload data when links enter the viewport
		defaultPreload: "viewport",
		// Zero handles its own deduping and caching internally
		// We want to be asked to preload every link
		defaultPreloadStaleTime: 0,
		defaultPreloadGcTime: 0,
		context: {
			// Zero instance will be populated by ZeroInit component
			// biome-ignore lint/suspicious/noExplicitAny: Zero populated at runtime
			zero: undefined as unknown as Zero<any, any>,
		} satisfies RouterContext,
	});

	return router;
};

// Register router types for type safety
declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
