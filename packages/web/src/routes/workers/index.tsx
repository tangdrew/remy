/**
 * Workers Route - Worker management dashboard
 * Shows all workers with real-time status updates
 * Allows editing worker names
 * Uses client-only rendering because of real-time hooks
 */

import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "../../components/AppLayout";
import { Header } from "../../components/Header";
import { WorkerList } from "../../components/workers/WorkerList";
import { useWorkers } from "../../hooks/useWorkers";

export const Route = createFileRoute("/workers/")({
	component: WorkersRoute,
	// Disable SSR for this route since it uses real-time hooks
	ssr: false,
});

function WorkersRoute() {
	const { workers, loading, error, refetch, updateWorkerById } = useWorkers();

	const handleUpdateWorker = async (id: string, name: string) => {
		await updateWorkerById(id, { name });
	};

	return (
		<AppLayout>
			{/* Header */}
			<Header className="bg-background/80 backdrop-blur border-b border-border/40">
				<div className="flex items-center justify-between w-full">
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
						<button
							type="button"
							onClick={refetch}
							disabled={loading}
							className="px-3 py-1.5 text-sm bg-primary/10 text-primary rounded-md hover:bg-primary/20 transition-colors disabled:opacity-50"
						>
							Refresh
						</button>
					</div>
				</div>
			</Header>

			{/* Main Content */}
			<div className="flex-1 overflow-auto p-6">
				<WorkerList
					workers={workers}
					loading={loading}
					error={error}
					onUpdateWorker={handleUpdateWorker}
					onRefetch={refetch}
				/>
			</div>
		</AppLayout>
	);
}
