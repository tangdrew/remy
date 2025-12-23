/**
 * LiveStore Provider for Remy Web Client
 *
 * Provides LiveStore context to the application.
 * Uses IndexedDB for browser storage.
 *
 * Note: @livestore/web accesses import.meta.env.DEV at module load time,
 * which fails during SSR. We use dynamic imports to ensure it only loads
 * on the client.
 */

import { LiveStoreProvider } from "@livestore/react";
import {
	type ReactNode,
	createContext,
	useContext,
	useEffect,
	useState,
} from "react";
import { HubConnection } from "@/components/HubConnection";
import { schema } from "./schema";

/**
 * Context to track if LiveStore is ready
 */
const LiveStoreReadyContext = createContext(false);

/**
 * Hook to check if LiveStore is ready (client-side and adapter loaded)
 */
export function useLiveStoreReady(): boolean {
	return useContext(LiveStoreReadyContext);
}

/**
 * Batch updates function for React rendering optimization
 */
function batchUpdates(fn: () => void): void {
	// In React 18+, updates are automatically batched
	fn();
}

/**
 * Inner provider that uses the web adapter (client-only)
 */
function LiveStoreProviderInner({ children }: { children: ReactNode }) {
	const [adapter, setAdapter] = useState<ReturnType<
		typeof import("@livestore/web").makeAdapter
	> | null>(null);

	useEffect(() => {
		// Dynamic import to avoid SSR issues with @livestore/web
		import("@livestore/web").then(({ makeAdapter }) => {
			setAdapter(
				makeAdapter({
					storage: { type: "indexeddb", dbName: "remy-web" },
				}),
			);
		});
	}, []);

	if (!adapter) {
		// Show nothing while loading the adapter on client
		return (
			<LiveStoreReadyContext.Provider value={false}>
				{children}
			</LiveStoreReadyContext.Provider>
		);
	}

	return (
		<LiveStoreProvider
			schema={schema}
			adapter={adapter}
			storeId="remy-web"
			batchUpdates={batchUpdates}
		>
			<HubConnection />
			<LiveStoreReadyContext.Provider value={true}>
				{children}
			</LiveStoreReadyContext.Provider>
		</LiveStoreProvider>
	);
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
	const [isClient, setIsClient] = useState(false);

	useEffect(() => {
		setIsClient(true);
	}, []);

	// During SSR, just render children without LiveStore
	if (!isClient) {
		return (
			<LiveStoreReadyContext.Provider value={false}>
				{children}
			</LiveStoreReadyContext.Provider>
		);
	}

	return <LiveStoreProviderInner>{children}</LiveStoreProviderInner>;
}
