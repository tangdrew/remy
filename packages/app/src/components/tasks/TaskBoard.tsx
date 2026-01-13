/**
 * TaskBoard - Eisenhower Matrix 2x2 grid with drag-and-drop
 */

import {
	DndContext,
	type DragEndEvent,
	DragOverlay,
	type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import type { TaskQuadrant as QuadrantType, Task } from "@/types/task";
import { TaskCard } from "./TaskCard";
import { TaskQuadrant } from "./TaskQuadrant";

interface TaskBoardProps {
	tasks: Task[];
	onMoveTask: (taskId: string, quadrant: QuadrantType) => void;
	onTaskClick?: (task: Task) => void;
}

export function TaskBoard({ tasks, onMoveTask, onTaskClick }: TaskBoardProps) {
	const [activeTask, setActiveTask] = useState<Task | null>(null);

	const getTasksByQuadrant = (quadrant: QuadrantType) => {
		return tasks.filter(
			(task) => task.quadrant === quadrant && !task.completed,
		);
	};

	const handleDragStart = (event: DragStartEvent) => {
		const task = event.active.data.current?.task as Task;
		setActiveTask(task);
	};

	const handleDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;

		if (over && active.id !== over.id) {
			const taskId = active.id as string;
			const targetQuadrant = over.id as QuadrantType;

			onMoveTask(taskId, targetQuadrant);
		}

		setActiveTask(null);
	};

	return (
		<DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<TaskQuadrant
					quadrant="do-first"
					tasks={getTasksByQuadrant("do-first")}
					onTaskClick={onTaskClick}
				/>
				<TaskQuadrant
					quadrant="schedule"
					tasks={getTasksByQuadrant("schedule")}
					onTaskClick={onTaskClick}
				/>
				<TaskQuadrant
					quadrant="delegate"
					tasks={getTasksByQuadrant("delegate")}
					onTaskClick={onTaskClick}
				/>
				<TaskQuadrant
					quadrant="delete"
					tasks={getTasksByQuadrant("delete")}
					onTaskClick={onTaskClick}
				/>
			</div>

			<DragOverlay>
				{activeTask ? <TaskCard task={activeTask} /> : null}
			</DragOverlay>
		</DndContext>
	);
}
