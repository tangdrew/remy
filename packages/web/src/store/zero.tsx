import { Zero } from "@rocicorp/zero";
import { ZeroProvider as ZeroProviderBase, useZero as useZeroBase, useQuery } from "@rocicorp/zero/react";
import { schema, type Schema } from "../../../hub/src/db/zero-schema.generated";
import type { ReactNode } from "react";

// Get the Zero cache URL from environment variable
const ZERO_CACHE_URL = import.meta.env.VITE_ZERO_CACHE_URL || "http://localhost:4848";

// Create Zero client instance
export const zero = new Zero({
  server: ZERO_CACHE_URL,
  schema,
  userID: "web-client", // TODO: Make this dynamic per user/session
});

// Provider component to wrap the app - uses Zero's official provider
export function ZeroProvider({ children }: { children: ReactNode }) {
  return <ZeroProviderBase zero={zero}>{children}</ZeroProviderBase>;
}

// Hook to access Zero instance
export function useZero(): Zero<Schema> {
  return useZeroBase<Schema>();
}

// Re-export Zero's useQuery hook for convenience
export { useQuery };
