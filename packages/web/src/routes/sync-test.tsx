/**
 * Sync Test Page - DISABLED
 *
 * This route was specific to LiveStore sync debugging.
 * Disabled during migration to Durable Streams.
 * TODO: Re-implement with Durable Streams if needed.
 */

import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/sync-test")({
	component: SyncTestPage,
});

function SyncTestPage() {
	return (
		<div className="container mx-auto p-8">
			<h1 className="text-2xl font-bold mb-4">Sync Test</h1>
			<p className="text-muted-foreground">
				This page was disabled during the migration to Durable Streams.
			</p>
			<p className="text-muted-foreground mt-2">
				The sync functionality is now handled by the Durable Streams protocol.
			</p>
		</div>
	);
}
