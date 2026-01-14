/**
 * WorkerList - displays list of workers with real-time status updates
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Worker } from "@/types/worker";
import { WorkerCard } from "./WorkerCard";

interface WorkerListProps {
	workers: Worker[];
	onUpdateWorker: (id: string, name: string) => Promise<void>;
}

export function WorkerList({ workers, onUpdateWorker }: WorkerListProps) {
	const inputId = useId();
	const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
	const [modalOpen, setModalOpen] = useState(false);
	const [editName, setEditName] = useState("");

	const handleEditName = (worker: Worker) => {
		setEditingWorker(worker);
		setEditName(worker.name || worker.id);
		setModalOpen(true);
	};

	const handleSaveName = async () => {
		if (!editingWorker) return;

		try {
			await onUpdateWorker(editingWorker.id, editName);
			setModalOpen(false);
			setEditingWorker(null);
			setEditName("");
		} catch (error) {
			console.error("Failed to update worker name:", error);
		}
	};

	const handleCancel = () => {
		setModalOpen(false);
		setEditingWorker(null);
		setEditName("");
	};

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

			{/* Edit Worker Name Modal */}
			<Dialog open={modalOpen} onOpenChange={setModalOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Edit Worker Name</DialogTitle>
						<DialogDescription>
							Give this worker a friendly name to identify it easily.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 py-4">
						<div className="space-y-2">
							<Label htmlFor={inputId}>Name</Label>
							<Input
								id={inputId}
								value={editName}
								onChange={(e) => setEditName(e.target.value)}
								placeholder="Enter worker name..."
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										handleSaveName();
									}
								}}
							/>
						</div>
						{editingWorker && (
							<div className="text-xs text-muted-foreground">
								ID: {editingWorker.id}
							</div>
						)}
					</div>

					<DialogFooter>
						<Button variant="outline" onClick={handleCancel}>
							Cancel
						</Button>
						<Button onClick={handleSaveName}>Save</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
