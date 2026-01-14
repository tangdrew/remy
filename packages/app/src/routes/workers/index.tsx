/**
 * Workers Route - Worker management dashboard
 * Shows all workers with real-time status updates
 * Allows editing worker names
 *
 * Following app patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads data using context.zero.run()
 */

import { createFileRoute } from "@tanstack/react-router";
import { WorkerList } from "@/components/workers/WorkerList";
import { useWorkers } from "@/hooks/use-workers";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/workers/")({
	component: WorkersRoute,
	// Zero doesn't support SSR - disable it for this route
	ssr: false,
	// Preload worker data when this route is about to be visited
	loader: async ({ context }) => {
		// Guard against Zero not being initialized yet
		context.zero?.run(queries.workers.all());
	},
});

function WorkersRoute() {
	const { workers, updateWorker } = useWorkers();

	const handleUpdateWorker = async (id: string, name: string) => {
		await updateWorker(id, { name });
	};

	return (
		<div className="flex flex-col h-full overflow-hidden">
			{/* Page Header */}
			<div className="flex items-center justify-between w-full px-6 py-4 border-b border-border/40">
				<div>
					<h1 className="text-xl font-semibold">Workers</h1>
					<p className="text-sm text-muted-foreground">
						Manage connected workers and their capabilities
					</p>
				</div>
				<div className="flex items-center gap-2">
					<span className="text-sm text-muted-foreground">
						{workers.length} worker{workers.length !== 1 ? "s" : ""}
					</span>
				</div>
			</div>

			{/* Worker List */}
			<div className="flex-1 overflow-auto p-6">
				<WorkerList workers={workers} onUpdateWorker={handleUpdateWorker} />
			</div>
		</div>
	);
}
