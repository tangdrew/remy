/**
 * Zero React Provider
 *
 * Wraps the app with Zero's React provider for real-time data sync.
 * Configured for single-user mode with schema and mutators from the hub package.
 *
 * Environment Variables:
 * - VITE_ZERO_CACHE_URL: URL of the Zero cache server (defaults to http://localhost:4848)
 *
 * Usage:
 * ```tsx
 * import { RemyZeroProvider } from './components/providers/zero-provider'
 *
 * function App() {
 *   return (
 *     <RemyZeroProvider>
 *       <YourApp />
 *     </RemyZeroProvider>
 *   )
 * }
 * ```
 *
 * @see https://zero.rocicorp.dev/docs/react
 */

import { mutators } from '@remy/hub/db/zero-mutators'
import { queries, type ZeroContext } from '@remy/hub/db/zero-queries'
import { type Schema, schema } from '@remy/hub/db/zero-schema.generated'
import { Zero } from '@rocicorp/zero'
import {
  useQuery,
  useZero as useZeroBase,
  ZeroProvider as ZeroProviderBase,
} from '@rocicorp/zero/react'
import { type ReactNode, useEffect, useState } from 'react'

// Get the Zero cache URL from environment variable
const ZERO_CACHE_URL = import.meta.env.VITE_ZERO_CACHE_URL || 'http://localhost:4848'

// Default context for single-user app
// In the future, this could be extended for multi-user support
const defaultContext: ZeroContext = {
  userID: 'default-user',
}

// Zero client type
type ZeroClient = Zero<Schema>

// Lazy-initialize Zero client only on client side
let zeroInstance: ZeroClient | null = null

function getZeroClient(): ZeroClient {
  if (!zeroInstance) {
    zeroInstance = new Zero({
      server: ZERO_CACHE_URL,
      schema,
      userID: defaultContext.userID,
      context: defaultContext,
    })
  }
  return zeroInstance
}

// Export for components that need direct access (only use on client!)
export const zero =
  typeof window !== 'undefined' ? getZeroClient() : (null as unknown as ZeroClient)

/**
 * Provider component to wrap the app
 * Handles SSR gracefully by not rendering children until Zero is ready
 */
export function RemyZeroProvider({ children }: { children: ReactNode }) {
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // During SSR or before hydration, render a loading placeholder
  // This ensures useZero is only called when inside a real ZeroProvider
  if (!isMounted) {
    // Return a minimal shell that matches the app structure to avoid layout shift
    return (
      <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-pulse text-muted-foreground">Loading...</div>
        </div>
      </div>
    )
  }

  return <ZeroProviderBase zero={getZeroClient()}>{children}</ZeroProviderBase>
}

/**
 * Hook to access Zero instance with proper typing
 * Use this to access the Zero client in your components
 */
export function useZero(): ZeroClient {
  return useZeroBase<Schema>()
}

// Re-export Zero's useQuery hook for convenience
export { useQuery }

// Re-export queries for use in components
export { queries }

// Re-export mutators for use in components
export { mutators }
