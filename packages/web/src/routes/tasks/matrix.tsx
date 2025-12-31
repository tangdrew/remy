/**
 * Matrix Route - Eisenhower Matrix view
 * Displays tasks organized by importance and urgency quadrants
 */

import { createFileRoute } from "@tanstack/react-router";
import { QuadrantGrid } from "@/components/tasks/QuadrantGrid";
import { TaskDetailModal } from "@/components/tasks/TaskDetailModal";
import { useTasks } from "@/store";
import { useMemo, useState } from "react";
import type { TaskState } from "@remy/core/state/schema";
import { deriveQuadrant } from "@/lib/task-utils";
import { updateTask } from "@/lib/hub-client";
import type { TaskStatus } from "@remy/core";

export const Route = createFileRoute("/tasks/matrix")({
	component: MatrixRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function MatrixRoute() {
	const allTasks = useTasks();
	const [selectedTask, setSelectedTask] = useState<TaskState | null>(null);
	const [isModalOpen, setIsModalOpen] = useState(false);

	// Categorize tasks by quadrant
	const { doTasks, scheduleTasks, delegateTasks, dropTasks } = useMemo(() => {
		// Only include active tasks (not done or cancelled)
		const activeTasks = allTasks.filter(
			(t) => t.status !== "done" && t.status !== "cancelled"
		);

		// Categorize into quadrants
		const categorized = {
			doTasks: [] as TaskState[],
			scheduleTasks: [] as TaskState[],
			delegateTasks: [] as TaskState[],
			dropTasks: [] as TaskState[],
		};

		for (const task of activeTasks) {
			const quadrant = deriveQuadrant(task);

			switch (quadrant) {
				case "do":
					categorized.doTasks.push(task);
					break;
				case "schedule":
					categorized.scheduleTasks.push(task);
					break;
				case "delegate":
					categorized.delegateTasks.push(task);
					break;
				case "drop":
					categorized.dropTasks.push(task);
					break;
			}
		}

		// Sort each quadrant by priority (descending), then by due date (ascending)
		const sortTasks = (tasks: TaskState[]) => {
			return tasks.sort((a, b) => {
				// First by priority (descending)
				if (a.priority !== b.priority) {
					return b.priority - a.priority;
				}
				// Then by due date (ascending, nulls last)
				if (a.due_at && b.due_at) {
					return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
				}
				if (a.due_at) return -1;
				if (b.due_at) return 1;
				return 0;
			});
		};

		return {
			doTasks: sortTasks(categorized.doTasks),
			scheduleTasks: sortTasks(categorized.scheduleTasks),
			delegateTasks: sortTasks(categorized.delegateTasks),
			dropTasks: sortTasks(categorized.dropTasks),
		};
	}, [allTasks]);

	const handleTaskClick = (task: TaskState) => {
		setSelectedTask(task);
		setIsModalOpen(true);
	};

	const handleModalClose = (open: boolean) => {
		setIsModalOpen(open);
		if (!open) {
			// Clear selection after animation completes
			setTimeout(() => setSelectedTask(null), 200);
		}
	};

	const handleTaskToggle = async (task: TaskState) => {
		const newStatus: TaskStatus = task.status === "done" ? "todo" : "done";
		try {
			await updateTask(task.id, { status: newStatus });
		} catch (err) {
			console.error("Failed to update task status:", err);
		}
	};

	// Calculate total
	const totalTasks =
		doTasks.length +
		scheduleTasks.length +
		delegateTasks.length +
		dropTasks.length;

	return (
		<div className="flex flex-col h-full">
			{/* Main Content */}
			<div className="flex-1 overflow-auto">
				<div className="max-w-7xl mx-auto p-8">
					{/* Page Header */}
					<div className="mb-6">
						<h1 className="text-3xl font-bold mb-2">Eisenhower Matrix</h1>
						<p className="text-muted-foreground">
							Organize tasks by importance and urgency
						</p>
						<p className="text-sm text-muted-foreground mt-1">
							{totalTasks} active {totalTasks === 1 ? "task" : "tasks"}
						</p>
					</div>

					{/* Matrix Grid */}
					{totalTasks === 0 ? (
						<div className="flex items-center justify-center py-12">
							<p className="text-muted-foreground text-sm">
								No active tasks to display
							</p>
						</div>
					) : (
						<QuadrantGrid
							doTasks={doTasks}
							scheduleTasks={scheduleTasks}
							delegateTasks={delegateTasks}
							dropTasks={dropTasks}
							onTaskClick={handleTaskClick}
							onTaskToggle={handleTaskToggle}
						/>
					)}
				</div>
			</div>

			<TaskDetailModal
				task={selectedTask}
				open={isModalOpen}
				onOpenChange={handleModalClose}
			/>
		</div>
	);
}
