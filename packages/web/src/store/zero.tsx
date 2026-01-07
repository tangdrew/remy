import { Zero } from "@rocicorp/zero";
import { schema, type Schema } from "../../../hub/src/db/zero-schema.generated";
import { createContext, useContext, type ReactNode } from "react";

// Get the Zero cache URL from environment variable
const ZERO_CACHE_URL = import.meta.env.VITE_ZERO_CACHE_URL || "http://localhost:4848";

// Create Zero client instance
export const zero = new Zero({
  server: ZERO_CACHE_URL,
  schema,
  userID: "web-client", // TODO: Make this dynamic per user/session
});

// Create React context for Zero
const ZeroContext = createContext<Zero<Schema> | null>(null);

// Provider component to wrap the app
export function ZeroProvider({ children }: { children: ReactNode }) {
  return <ZeroContext.Provider value={zero}>{children}</ZeroContext.Provider>;
}

// Hook to access Zero instance
export function useZero(): Zero<Schema> {
  const context = useContext(ZeroContext);
  if (!context) {
    throw new Error("useZero must be used within a ZeroProvider");
  }
  return context;
}

// Re-export Zero's useQuery hook for convenience
export { useQuery } from "@rocicorp/zero/react";
