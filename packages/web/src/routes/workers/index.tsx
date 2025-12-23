import { createFileRoute } from "@tanstack/react-router";
import { WorkerCard } from "@/components/workers/WorkerCard";
import { useWorkers } from "@/hooks/useWorkers";
import { Button } from "@/components/ui/button";
import { RefreshCw, Server, AlertCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { useLiveStoreReady } from "@/store";

export const Route = createFileRoute("/workers/")({
	component: WorkersPage,
});

function WorkersPage() {
	const isReady = useLiveStoreReady();

	if (!isReady) {
		return <WorkersPageSkeleton />;
	}

	return <WorkersPageContent />;
}

function WorkersPageContent() {
	const workers = useWorkers();
	const [isRefreshing, setIsRefreshing] = useState(false);

	// Compute worker statistics
	const stats = useMemo(() => {
		const online = workers.filter((w) => w.status === "online").length;
		const busy = workers.filter((w) => w.status === "busy").length;
		const offline = workers.filter((w) => w.status === "offline").length;

		return { online, busy, offline, total: workers.length };
	}, [workers]);

	// Handle manual reconnect for a worker
	const handleReconnect = async (workerId: string) => {
		// TODO: Implement actual reconnect logic via hub API
		console.log("Reconnecting worker:", workerId);
		// This would typically send a reconnect request to the hub
	};

	// Handle refresh all workers
	const handleRefresh = async () => {
		setIsRefreshing(true);
		// TODO: Implement actual refresh logic via hub API
		console.log("Refreshing all workers");
		setTimeout(() => setIsRefreshing(false), 1000);
	};

	return (
		<div className="p-6 space-y-6">
			{/* Header Section */}
			<div className="flex items-start justify-between">
				<div>
					<h1 className="text-3xl font-bold mb-2">Workers</h1>
					<p className="text-muted-foreground">
						Manage and monitor connected worker instances
					</p>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={handleRefresh}
					disabled={isRefreshing}
				>
					<RefreshCw
						className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
					/>
					Refresh
				</Button>
			</div>

			{/* Statistics Section */}
			{workers.length > 0 && (
				<div className="grid gap-4 md:grid-cols-4">
					<div className="bg-card border rounded-lg p-4">
						<div className="flex items-center gap-2 text-muted-foreground mb-1">
							<Server className="w-4 h-4" />
							<span className="text-sm font-medium">Total Workers</span>
						</div>
						<p className="text-2xl font-bold">{stats.total}</p>
					</div>
					<div className="bg-card border rounded-lg p-4">
						<div className="flex items-center gap-2 text-green-600 mb-1">
							<div className="w-2 h-2 rounded-full bg-green-500" />
							<span className="text-sm font-medium">Online</span>
						</div>
						<p className="text-2xl font-bold">{stats.online}</p>
					</div>
					<div className="bg-card border rounded-lg p-4">
						<div className="flex items-center gap-2 text-blue-600 mb-1">
							<div className="w-2 h-2 rounded-full bg-blue-500" />
							<span className="text-sm font-medium">Busy</span>
						</div>
						<p className="text-2xl font-bold">{stats.busy}</p>
					</div>
					<div className="bg-card border rounded-lg p-4">
						<div className="flex items-center gap-2 text-red-600 mb-1">
							<div className="w-2 h-2 rounded-full bg-red-500" />
							<span className="text-sm font-medium">Offline</span>
						</div>
						<p className="text-2xl font-bold">{stats.offline}</p>
					</div>
				</div>
			)}

			{/* Workers Grid */}
			{workers.length > 0 ? (
				<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
					{workers.map((worker) => (
						<WorkerCard
							key={worker.id}
							worker={worker}
							onReconnect={handleReconnect}
						/>
					))}
				</div>
			) : (
				<div className="flex flex-col items-center justify-center py-12 px-4 border-2 border-dashed rounded-lg">
					<AlertCircle className="w-12 h-12 text-muted-foreground mb-4" />
					<h3 className="text-lg font-semibold mb-2">No Workers Connected</h3>
					<p className="text-sm text-muted-foreground text-center max-w-md mb-4">
						There are currently no workers connected to the hub. Workers will
						appear here once they register.
					</p>
					<Button variant="outline" onClick={handleRefresh}>
						<RefreshCw className="w-4 h-4" />
						Refresh
					</Button>
				</div>
			)}
		</div>
	);
}

function WorkersPageSkeleton() {
	return (
		<div className="p-6 space-y-6">
			<div className="flex items-start justify-between">
				<div>
					<h1 className="text-3xl font-bold mb-2">Workers</h1>
					<p className="text-muted-foreground">
						Manage and monitor connected worker instances
					</p>
				</div>
				<Button variant="outline" size="sm" disabled>
					<RefreshCw className="w-4 h-4" />
					Refresh
				</Button>
			</div>
			<div className="flex items-center justify-center py-12">
				<p className="text-muted-foreground">Loading workers...</p>
			</div>
		</div>
	);
}
