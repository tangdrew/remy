"use client";

/**
 * LiveStore Provider for Remy Web Client
 *
 * Provides LiveStore context to the application.
 * Uses OPFS for browser storage.
 *
 * NOTE: The "use client" directive ensures this module is only evaluated
 * in the browser, which is required for Worker and SharedWorker APIs.
 */

import { makePersistedAdapter } from "@livestore/adapter-web";
import LiveStoreSharedWorker from "@livestore/adapter-web/shared-worker?sharedworker";
import { LiveStoreProvider } from "@livestore/react";
import type { ReactNode } from "react";
import { unstable_batchedUpdates as batchUpdates } from "react-dom";

import LiveStoreWorker from "./livestore.worker?worker";
import { schema } from "./schema";

// Create the adapter - this must be done at module level for Vite to properly
// handle the ?worker and ?sharedworker imports
const adapter = makePersistedAdapter({
  storage: { type: "opfs" },
  worker: LiveStoreWorker,
  sharedWorker: LiveStoreSharedWorker,
});

/**
 * StoreProvider wraps the application with LiveStore context
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  // On the server, render a loading placeholder
  // LiveStore only works in browser environments
  if (typeof window === "undefined") {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-foreground">
        <div className="text-center">
          <div className="text-lg font-medium">Loading...</div>
        </div>
      </div>
    );
  }

  return (
    <LiveStoreProvider
      schema={schema}
      adapter={adapter}
      storeId="remy-web"
      batchUpdates={batchUpdates}
      renderLoading={(status) => (
        <div className="flex h-screen items-center justify-center bg-background text-foreground">
          <div className="text-center">
            <div className="text-lg font-medium">Loading LiveStore...</div>
            <div className="text-sm text-muted-foreground">{status.stage}</div>
          </div>
        </div>
      )}
      renderError={(error) => (
        <div className="flex h-screen items-center justify-center bg-background text-foreground">
          <div className="text-center text-destructive">
            <div className="text-lg font-medium">LiveStore Error</div>
            <div className="text-sm">
              {error instanceof Error ? error.message : String(error)}
            </div>
          </div>
        </div>
      )}
    >
      {children}
    </LiveStoreProvider>
  );
}

// Re-export schema and types for convenience
export { events, schema, tables } from "./schema";
export type { WebEvents, WebSchema, WebTables } from "./schema";
