/**
 * /orchestrate - Orchestrator Mode for managing multiple tasks and threads
 *
 * Linear-style Kanban board layout:
 * - Attention banner showing threads needing input
 * - Four columns: Todo, In Progress, In Review, Done
 * - Drag and drop between columns using dnd-kit
 * - Clickable task cards with detail modal
 * - Focus Mode navigation from cards
 */

import {
	closestCorners,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	type DragStartEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
	ActivityFeed,
	AttentionBanner,
	OrchestratorLayout,
	OrchestratorTaskModal,
	TaskColumn,
	TriageQueue,
} from "@/components/orchestrator";
import { OrchestratorTaskCard } from "@/components/orchestrator/OrchestratorTaskCard";
import type { ColumnId } from "@/components/orchestrator/TaskColumn";
import {
	type TaskWithExecution,
	useOrchestratorData,
} from "@/hooks/use-orchestrator-data";
import { queries, useZero } from "@/store/zero";
import { mutators } from "@/store/zero-mutators";

export const Route = createFileRoute("/orchestrate")({
	component: OrchestratorMode,
	ssr: false,
	validateSearch: (search: Record<string, unknown>) => ({
		triage: search.triage === true || search.triage === "true",
		view:
			typeof search.view === "string" &&
			(search.view === "board" || search.view === "activity")
				? search.view
				: "board",
	}),
	loader: async ({ context }) => {
		// Preload all incomplete tasks and active threads
		context.zero?.run(queries.tasks.incomplete());
		context.zero?.run(queries.threads.withActiveWork());
	},
});

function OrchestratorMode() {
	const { triage, view } = Route.useSearch();
	const navigate = useNavigate();
	const z = useZero();
	const {
		todoTasks,
		inProgressTasks,
		inReviewTasks,
		doneTasks,
		allWaitingThreads,
		waitingThreadCount,
	} = useOrchestratorData();

	// Modal state for task details
	const [selectedTask, setSelectedTask] = useState<TaskWithExecution | null>(
		null,
	);
	const [modalOpen, setModalOpen] = useState(false);

	// Drag state
	const [activeTask, setActiveTask] = useState<TaskWithExecution | null>(null);

	// Create a map of all tasks for quick lookup
	const allTasksMap = useMemo(() => {
		const map = new Map<string, TaskWithExecution>();
		for (const task of [
			...todoTasks,
			...inProgressTasks,
			...inReviewTasks,
			...doneTasks,
		]) {
			map.set(task.id, task);
		}
		return map;
	}, [todoTasks, inProgressTasks, inReviewTasks, doneTasks]);

	// Drag sensors with distance constraint to allow clicks
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
		useSensor(KeyboardSensor),
	);

	const handleTaskClick = (task: TaskWithExecution) => {
		setSelectedTask(task);
		setModalOpen(true);
	};

	const handleMarkComplete = async (taskId: string) => {
		await z.mutate(
			mutators.tasks.moveToStatus({
				id: taskId,
				status: "done",
				timestamp: Date.now(),
			}),
		);
	};

	const handleDragStart = (event: DragStartEvent) => {
		const { active } = event;
		const task = allTasksMap.get(active.id as string);
		if (task) {
			setActiveTask(task);
		}
	};

	const handleDragEnd = async (event: DragEndEvent) => {
		const { active, over } = event;
		setActiveTask(null);

		if (!over) return;

		const taskId = active.id as string;
		const overId = over.id as string;

		// Determine target column
		let targetColumn: ColumnId | null = null;

		// Check if dropped on a column directly
		if (["todo", "in-progress", "in-review", "done"].includes(overId)) {
			targetColumn = overId as ColumnId;
		} else {
			// Dropped on another task - find which column that task is in
			const overData = over.data.current;
			if (overData?.type === "column") {
				targetColumn = overData.columnId as ColumnId;
			} else {
				// Find which column the target task is in
				if (todoTasks.some((t) => t.id === overId)) {
					targetColumn = "todo";
				} else if (inProgressTasks.some((t) => t.id === overId)) {
					targetColumn = "in-progress";
				} else if (inReviewTasks.some((t) => t.id === overId)) {
					targetColumn = "in-review";
				} else if (doneTasks.some((t) => t.id === overId)) {
					targetColumn = "done";
				}
			}
		}

		if (!targetColumn) return;

		const task = allTasksMap.get(taskId);
		if (!task) return;

		// Only update if status would change (for done column)
		// For other columns, we might want different behavior based on execution state
		if (targetColumn === "done" && task.status !== "done") {
			await z.mutate(
				mutators.tasks.moveToStatus({
					id: taskId,
					status: "done",
					timestamp: Date.now(),
				}),
			);
		} else if (targetColumn !== "done" && task.status === "done") {
			// Moving from done back to today
			await z.mutate(
				mutators.tasks.moveToStatus({
					id: taskId,
					status: "today",
					timestamp: Date.now(),
				}),
			);
		}
	};

	// Show triage queue if ?triage=true
	if (triage && waitingThreadCount > 0) {
		return (
			<TriageQueue
				threads={allWaitingThreads}
				onClose={() => {
					// Navigate back to orchestrator without triage param
					navigate({ to: "/orchestrate", search: { triage: false, view } });
				}}
			/>
		);
	}

	return (
		<>
			<OrchestratorLayout
				header={
					<div className="px-4 py-3 border-b border-border/50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
						<div className="flex items-center gap-4">
							<h1 className="text-sm font-semibold">My Tasks</h1>
							<div className="flex items-center gap-1">
								<button
									type="button"
									onClick={() =>
										navigate({
											to: "/orchestrate",
											search: { triage, view: "board" },
										})
									}
									className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
										view === "board"
											? "bg-accent text-accent-foreground"
											: "text-muted-foreground hover:text-foreground hover:bg-accent/50"
									}`}
								>
									Board
								</button>
								<button
									type="button"
									onClick={() =>
										navigate({
											to: "/orchestrate",
											search: { triage, view: "activity" },
										})
									}
									className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
										view === "activity"
											? "bg-accent text-accent-foreground"
											: "text-muted-foreground hover:text-foreground hover:bg-accent/50"
									}`}
								>
									Activity
								</button>
							</div>
							<div className="flex-1" />
							{waitingThreadCount > 0 && (
								<span className="px-2 py-1 text-xs font-medium rounded-md bg-orange-500/20 text-orange-600 dark:text-orange-400">
									{waitingThreadCount} waiting for input
								</span>
							)}
						</div>
					</div>
				}
				banner={
					waitingThreadCount > 0 && (
						<AttentionBanner count={waitingThreadCount} />
					)
				}
				content={
					view === "activity" ? (
						<ActivityFeed />
					) : (
						<DndContext
							sensors={sensors}
							collisionDetection={closestCorners}
							onDragStart={handleDragStart}
							onDragEnd={handleDragEnd}
						>
							<div className="flex gap-4 p-4 h-full overflow-x-auto bg-muted/30">
								<TaskColumn
									id="todo"
									title="Todo"
									tasks={todoTasks}
									variant="default"
									emptyMessage="No tasks to do"
									onTaskClick={handleTaskClick}
								/>
								<TaskColumn
									id="in-progress"
									title="In Progress"
									tasks={inProgressTasks}
									variant="primary"
									emptyMessage="No tasks in progress"
									onTaskClick={handleTaskClick}
								/>
								<TaskColumn
									id="in-review"
									title="In Review"
									tasks={inReviewTasks}
									variant="warning"
									emptyMessage="No tasks waiting"
									onTaskClick={handleTaskClick}
								/>
								<TaskColumn
									id="done"
									title="Done"
									tasks={doneTasks}
									variant="success"
									emptyMessage="No completed tasks today"
									onTaskClick={handleTaskClick}
								/>
							</div>

							{/* Drag overlay for visual feedback */}
							<DragOverlay>
								{activeTask && (
									<OrchestratorTaskCard task={activeTask} isDragOverlay />
								)}
							</DragOverlay>
						</DndContext>
					)
				}
			/>

			<OrchestratorTaskModal
				task={selectedTask}
				open={modalOpen}
				onOpenChange={setModalOpen}
				onMarkComplete={handleMarkComplete}
			/>
		</>
	);
}
