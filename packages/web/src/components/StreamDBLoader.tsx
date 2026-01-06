/**
 * StreamDBLoader component
 *
 * Wraps the application and manages StreamDB loading state.
 * Shows loading spinner during initial sync, error state on failure,
 * and renders children when ready.
 */

import { useEffect, useSyncExternalStore } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { preloadDB, getStreamStatus, subscribeToStatus } from "../store/db";
import { Button } from "./ui/button";

interface StreamDBLoaderProps {
	children: React.ReactNode;
}

export function StreamDBLoader({ children }: StreamDBLoaderProps) {
	const { status, error } = useSyncExternalStore(
		subscribeToStatus,
		getStreamStatus,
	);

	useEffect(() => {
		preloadDB().catch(console.error);
	}, []);

	if (status === "idle" || status === "loading") {
		return (
			<div className="flex items-center justify-center h-screen bg-background">
				<div className="text-center">
					<Loader2 className="w-8 h-8 mx-auto mb-4 text-primary animate-spin" />
					<p className="text-sm text-muted-foreground">
						Connecting to server...
					</p>
				</div>
			</div>
		);
	}

	if (status === "error") {
		return (
			<div className="flex items-center justify-center h-screen bg-background">
				<div className="text-center max-w-md px-4">
					<AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
					<h2 className="text-lg font-semibold mb-2">Unable to connect</h2>
					<p className="text-sm text-muted-foreground mb-4">
						{error?.message || "Failed to load data from server"}
					</p>
					<Button onClick={() => window.location.reload()}>Reload</Button>
				</div>
			</div>
		);
	}

	// status === 'ready'
	return <>{children}</>;
}
