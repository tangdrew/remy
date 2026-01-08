/**
 * Zero Client Setup
 *
 * Configures the Zero sync client with:
 * - Schema from the hub package
 * - Named queries for type-safe data access
 * - Context for future user authentication
 *
 * Zero only works on the client-side, so we lazy-initialize it
 * and skip rendering the provider during SSR.
 *
 * @see https://zero.rocicorp.dev/docs/react
 */

import { Zero } from "@rocicorp/zero";
import {
  ZeroProvider as ZeroProviderBase,
  useZero as useZeroBase,
  useQuery,
} from "@rocicorp/zero/react";
import { schema, type Schema } from "../../../hub/src/db/zero-schema.generated";
import { queries, type ZeroContext } from "../../../hub/src/db/zero-queries";
import { type ReactNode, useState, useEffect } from "react";

// Get the Zero cache URL from environment variable
const ZERO_CACHE_URL =
  import.meta.env.VITE_ZERO_CACHE_URL || "http://localhost:4848";

// Default context for unauthenticated users
// When we add auth, this will be populated from the session
const defaultContext: ZeroContext = {
  userID: "web-client",
};

// Lazy-initialize Zero client only on client side
let zeroInstance: Zero<Schema> | null = null;

function getZeroClient(): Zero<Schema> {
  if (!zeroInstance) {
    zeroInstance = new Zero({
      server: ZERO_CACHE_URL,
      schema,
      queries,
      userID: defaultContext.userID,
      context: defaultContext,
    });
  }
  return zeroInstance;
}

// Export for components that need direct access (only use on client!)
export const zero = typeof window !== "undefined" ? getZeroClient() : (null as unknown as Zero<Schema>);

// Provider component to wrap the app - handles SSR gracefully
export function ZeroProvider({ children }: { children: ReactNode }) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // During SSR or before hydration, just render children without Zero
  // This prevents "Unexpected end of JSON input" errors during SSR
  if (!isMounted) {
    return <>{children}</>;
  }

  return <ZeroProviderBase zero={getZeroClient()}>{children}</ZeroProviderBase>;
}

// Hook to access Zero instance
export function useZero(): Zero<Schema> {
  return useZeroBase<Schema>();
}

// Re-export Zero's useQuery hook for convenience
export { useQuery };

// Re-export queries for use in components
export { queries };
