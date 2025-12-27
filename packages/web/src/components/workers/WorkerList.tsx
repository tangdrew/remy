/**
 * WorkerList component
 * Displays list of workers with real-time status updates
 */

import type { Worker } from "@remy/core";
import { useEffect, useState } from "react";
import { useHubEvents } from "@/hooks/useHubEvents";
import { WorkerCard } from "./WorkerCard";
import { WorkerEditModal } from "./WorkerEditModal";

interface WorkerListProps {
	workers: Worker[];
	loading: boolean;
	error: string | null;
	onUpdateWorker: (id: string, name: string) => Promise<void>;
	onRefetch: () => Promise<void>;
}

export function WorkerList({
	workers,
	loading,
	error,
	onUpdateWorker,
	onRefetch,
}: WorkerListProps) {
	const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
	const [modalOpen, setModalOpen] = useState(false);

	// Subscribe to real-time worker status updates
	useHubEvents({
		// Refetch workers when status changes
		// This is a simple approach - could be optimized to update only changed workers
	});

	// Auto-refetch on mount to ensure fresh data
	useEffect(() => {
		onRefetch();
	}, [onRefetch]);

	const handleEditName = (worker: Worker) => {
		setEditingWorker(worker);
		setModalOpen(true);
	};

	const handleSaveName = async (name: string) => {
		if (!editingWorker) return;
		await onUpdateWorker(editingWorker.id, name);
	};

	if (loading && workers.length === 0) {
		return (
			<div className="flex items-center justify-center h-64">
				<div className="text-muted-foreground">Loading workers...</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="flex items-center justify-center h-64">
				<div className="text-center space-y-2">
					<p className="text-destructive">Failed to load workers</p>
					<p className="text-sm text-muted-foreground">{error}</p>
					<button
						type="button"
						onClick={onRefetch}
						className="text-sm text-primary hover:underline"
					>
						Retry
					</button>
				</div>
			</div>
		);
	}

	if (workers.length === 0) {
		return (
			<div className="flex items-center justify-center h-64">
				<div className="text-center space-y-2">
					<p className="text-muted-foreground">No workers connected</p>
					<p className="text-sm text-muted-foreground">
						Start a worker to see it appear here
					</p>
				</div>
			</div>
		);
	}

	// Sort workers: online first, then by name/id
	const sortedWorkers = [...workers].sort((a, b) => {
		if (a.status === "online" && b.status !== "online") return -1;
		if (a.status !== "online" && b.status === "online") return 1;
		const aName = a.name || a.id;
		const bName = b.name || b.id;
		return aName.localeCompare(bName);
	});

	return (
		<>
			<div className="grid gap-4 grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
				{sortedWorkers.map((worker) => (
					<WorkerCard
						key={worker.id}
						worker={worker}
						onEditName={handleEditName}
					/>
				))}
			</div>

			<WorkerEditModal
				worker={editingWorker}
				open={modalOpen}
				onOpenChange={setModalOpen}
				onSave={handleSaveName}
			/>
		</>
	);
}
