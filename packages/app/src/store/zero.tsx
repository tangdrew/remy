/**
 * Zero Store Exports
 *
 * This file re-exports Zero utilities for use throughout the app.
 * The main initialization is handled by ZeroInit component.
 *
 * Usage:
 * - Use ZeroInit in app layout to initialize Zero
 * - Use useZero() hook to access Zero instance in components
 * - Use useQuery() to subscribe to queries
 * - Use queries.* for query definitions
 * - Use mutators.* with zero.mutate() for mutations
 *
 * @see ./zero-init.tsx for initialization
 * @see https://zero.rocicorp.dev/docs/react
 */

import { useZero as useZeroBase, useQuery } from "@rocicorp/zero/react";
import type { Zero } from "@rocicorp/zero";
import { schema, type Schema } from "../../../hub/src/db/zero-schema.generated";
import { queries, type ZeroContext } from "../../../hub/src/db/zero-queries";
import { mutators, type Mutators } from "../../../hub/src/db/zero-mutators";

// Re-export ZeroInit as the primary provider
export { ZeroInit } from "./zero-init";

// Zero client type - using any for complex generics
// biome-ignore lint/suspicious/noExplicitAny: Zero's complex type generics
export type ZeroClient = Zero<any, any>;

/**
 * Hook to access Zero instance with proper typing
 * Use this in components to run queries and mutations
 */
export function useZero(): ZeroClient {
	// biome-ignore lint/suspicious/noExplicitAny: Zero's complex type generics
	return useZeroBase<any, any>();
}

// Re-export Zero's useQuery hook for convenience
export { useQuery };

// Re-export queries for use in components
export { queries };

// Re-export mutators for use in components
export { mutators };

// Re-export schema for type inference
export { schema };

// Re-export types
export type { Schema, Mutators, ZeroContext };
