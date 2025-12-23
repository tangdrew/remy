import { createFileRoute } from "@tanstack/react-router";
import { WorkerCard } from "~/components/workers/WorkerCard";
import { useWorkers } from "~/hooks/useWorkers";

export const Route = createFileRoute("/workers/")({
	component: WorkersPage,
});

function WorkersPage() {
	const workers = useWorkers();

	return (
		<div className="p-6">
			<h1 className="text-2xl font-bold mb-6">Workers</h1>
			<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
				{workers.map((worker) => (
					<WorkerCard key={worker.id} worker={worker} />
				))}
			</div>
			{workers.length === 0 && (
				<p className="text-muted-foreground">No workers connected</p>
			)}
		</div>
	);
}
