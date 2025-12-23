/**
 * LiveStore Provider for Remy Web Client
 *
 * Provides LiveStore context to the application.
 * Uses IndexedDB for browser storage.
 */

import { LiveStoreProvider } from "@livestore/react";
import { makeAdapter } from "@livestore/web";
import { type ReactNode, useMemo } from "react";
import { schema } from "./schema";

/**
 * Batch updates function for React rendering optimization
 */
function batchUpdates(fn: () => void): void {
	// In React 18+, updates are automatically batched
	fn();
}

/**
 * StoreProvider wraps the application with LiveStore context
 *
 * @example
 * ```tsx
 * <StoreProvider>
 *   <App />
 * </StoreProvider>
 * ```
 */
export function StoreProvider({ children }: { children: ReactNode }) {
	// Create web adapter with IndexedDB storage
	const adapter = useMemo(
		() =>
			makeAdapter({
				storage: { type: "indexeddb", dbName: "remy-web" },
			}),
		[],
	);

	return (
		<LiveStoreProvider
			schema={schema}
			adapter={adapter}
			storeId="remy-web"
			batchUpdates={batchUpdates}
		>
			{children}
		</LiveStoreProvider>
	);
}
