/**
 * Task data hook - Zero Sync integration
 * Uses Zero queries for real-time task sync across devices
 */

import { useCallback, useMemo } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type { Task, TaskPriority, TaskStatus } from "../types/task";

// Core task interface for Zero row conversion
interface CoreTask {
	id: string;
	source: string;
	sourceId: string | null;
	title: string;
	description: string | null;
	status: TaskStatus;
	priority: number;
	dueAt: Date | null;
	scheduledAt: Date | null;
	project: string | null;
	tags: string[];
	obsidianFile: string | null;
	obsidianLine: number | null;
	obsidianChecksum: string | null;
	obsidianSyncedAt: Date | null;
	threadId: string | null;
	agentActionable: boolean;
	sortOrder: string | null;
	completedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

interface CreateTaskInput {
	title: string;
	description?: string;
	dueDate?: Date;
	priority: TaskPriority;
	status?: TaskStatus;
	scheduledAt?: Date;
	tags?: string[];
	agentActionable?: boolean;
}

interface UpdateTaskInput {
	title?: string;
	description?: string;
	dueDate?: Date;
	priority?: TaskPriority;
	tags?: string[];
	agentActionable?: boolean;
	completed?: boolean;
}

interface UseTasksReturn {
	tasks: Task[];
	createTask: (input: CreateTaskInput) => Promise<Task>;
	updateTask: (taskId: string, updates: UpdateTaskInput) => Promise<void>;
	deleteTask: (taskId: string) => Promise<void>;
	moveToStatus: (
		taskId: string,
		status: TaskStatus,
		scheduledAt?: Date,
	) => Promise<void>;
	toggleComplete: (taskId: string) => Promise<void>;
	getTasksByStatus: (status: TaskStatus) => Task[];
	updateSortOrder: (taskId: string, sortOrder: string) => Promise<void>;
}

/**
 * Map TaskPriority to database priority number
 */
function taskPriorityToNumber(priority: TaskPriority): number {
	switch (priority) {
		case "high":
			return 3;
		case "medium":
			return 2;
		case "low":
			return 1;
		default:
			return 0;
	}
}

/**
 * Map database priority number to TaskPriority
 */
function numberToTaskPriority(priority: number): TaskPriority {
	if (priority >= 3) return "high";
	if (priority >= 2) return "medium";
	if (priority >= 1) return "low";
	return "low"; // Default
}

/**
 * Convert Core Task to App Task
 */
function convertToAppTask(coreTask: CoreTask): Task {
	return {
		id: coreTask.id,
		title: coreTask.title,
		description: coreTask.description || undefined,
		dueDate: coreTask.dueAt || undefined,
		scheduledAt: coreTask.scheduledAt || undefined,
		priority: numberToTaskPriority(coreTask.priority),
		status: coreTask.status,
		tags: coreTask.tags || [],
		agentActionable: coreTask.agentActionable,
		completed: coreTask.status === "done",
		completedAt: coreTask.completedAt || undefined,
		createdAt: coreTask.createdAt,
		sortOrder: coreTask.sortOrder,
	};
}

export function useTasks(): UseTasksReturn {
	const zero = useZero();
	const [rows] = useQuery(queries.tasks.all());

	// Convert Zero rows to Core Tasks to App Tasks
	const tasks = useMemo(() => {
		return rows.map((row: any): Task => {
			const coreTask: CoreTask = {
				id: row.id,
				source: row.source ?? "web",
				sourceId: row.source_id ?? null,
				title: row.title,
				description: row.description ?? null,
				status: row.status ?? "inbox",
				priority: row.priority ?? 0,
				dueAt: row.due_at ? new Date(row.due_at) : null,
				scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
				project: row.project ?? null,
				tags: Array.isArray(row.tags) ? row.tags : [],
				obsidianFile: row.obsidian_file ?? null,
				obsidianLine: row.obsidian_line ?? null,
				obsidianChecksum: row.obsidian_checksum ?? null,
				obsidianSyncedAt: row.obsidian_synced_at
					? new Date(row.obsidian_synced_at)
					: null,
				threadId: row.thread_id ?? null,
				agentActionable: row.agent_actionable === 1,
				sortOrder: row.sort_order ?? null,
				completedAt: row.completed_at ? new Date(row.completed_at) : null,
				createdAt: row.created_at ? new Date(row.created_at) : new Date(),
				updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
			};
			return convertToAppTask(coreTask);
		});
	}, [rows]);

	const createTask = useCallback(
		async (input: CreateTaskInput): Promise<Task> => {
			const taskId = crypto.randomUUID();
			const timestamp = Date.now();

			try {
				// Use Zero mutator to create task
				await zero.mutate(
					mutators.tasks.create({
						id: taskId,
						source: "web",
						title: input.title,
						description: input.description,
						status: input.status || "inbox",
						priority: taskPriorityToNumber(input.priority),
						due_at: input.dueDate ? input.dueDate.getTime() : undefined,
						scheduled_at: input.scheduledAt
							? input.scheduledAt.getTime()
							: undefined,
						tags: input.tags || [],
						agent_actionable: input.agentActionable ? 1 : 0,
						timestamp,
					}),
				);

				// Build and return the created task
				const coreTask: CoreTask = {
					id: taskId,
					source: "web",
					sourceId: null,
					title: input.title,
					description: input.description ?? null,
					status: input.status || "inbox",
					priority: taskPriorityToNumber(input.priority),
					dueAt: input.dueDate || null,
					scheduledAt: input.scheduledAt || null,
					project: null,
					tags: input.tags || [],
					obsidianFile: null,
					obsidianLine: null,
					obsidianChecksum: null,
					obsidianSyncedAt: null,
					threadId: null,
					agentActionable: input.agentActionable || false,
					sortOrder: null,
					completedAt: null,
					createdAt: new Date(timestamp),
					updatedAt: new Date(timestamp),
				};

				return convertToAppTask(coreTask);
			} catch (error) {
				console.error("[useTasks] Failed to create task:", error);
				throw error;
			}
		},
		[zero],
	);

	const updateTask = useCallback(
		async (taskId: string, updates: UpdateTaskInput) => {
			try {
				const timestamp = Date.now();
				const updateData: {
					id: string;
					title?: string;
					description?: string;
					due_at?: number;
					priority?: number;
					tags?: string[];
					agent_actionable?: number;
					status?: string;
					completed_at?: number;
					timestamp: number;
				} = {
					id: taskId,
					timestamp,
				};

				if (updates.title !== undefined) updateData.title = updates.title;
				if (updates.description !== undefined)
					updateData.description = updates.description;
				if (updates.dueDate !== undefined)
					updateData.due_at = updates.dueDate.getTime();
				if (updates.priority !== undefined)
					updateData.priority = taskPriorityToNumber(updates.priority);
				if (updates.tags !== undefined) updateData.tags = updates.tags;
				if (updates.agentActionable !== undefined)
					updateData.agent_actionable = updates.agentActionable ? 1 : 0;
				if (updates.completed !== undefined) {
					updateData.status = updates.completed ? "done" : "todo";
					updateData.completed_at = updates.completed ? timestamp : undefined;
				}

				// Use Zero mutator to update task
				await zero.mutate(mutators.tasks.update(updateData));
			} catch (error) {
				console.error("[useTasks] Failed to update task:", error);
				throw error;
			}
		},
		[zero],
	);

	const deleteTask = useCallback(
		async (taskId: string) => {
			try {
				// Use Zero mutator to delete task
				await zero.mutate(mutators.tasks.delete({ id: taskId }));
			} catch (error) {
				console.error("[useTasks] Failed to delete task:", error);
				throw error;
			}
		},
		[zero],
	);

	const moveToStatus = useCallback(
		async (taskId: string, status: TaskStatus, scheduledAt?: Date) => {
			try {
				// Use Zero mutator to update task status
				await zero.mutate(
					mutators.tasks.moveToStatus({
						id: taskId,
						status,
						scheduled_at: scheduledAt ? scheduledAt.getTime() : undefined,
						timestamp: Date.now(),
					}),
				);
			} catch (error) {
				console.error("[useTasks] Failed to move task to status:", error);
				throw error;
			}
		},
		[zero],
	);

	const toggleComplete = useCallback(
		async (taskId: string) => {
			const task = tasks.find((t) => t.id === taskId);
			if (!task) return;

			try {
				const timestamp = Date.now();
				// Use Zero mutator to toggle task completion
				await zero.mutate(
					mutators.tasks.update({
						id: taskId,
						status: task.completed ? "todo" : "done",
						completed_at: task.completed ? undefined : timestamp,
						timestamp,
					}),
				);
			} catch (error) {
				console.error("[useTasks] Failed to toggle task completion:", error);
				throw error;
			}
		},
		[tasks, zero],
	);

	const getTasksByStatus = useCallback(
		(status: TaskStatus): Task[] => {
			return tasks.filter((task) => task.status === status);
		},
		[tasks],
	);

	const updateSortOrder = useCallback(
		async (taskId: string, sortOrder: string) => {
			try {
				await zero.mutate(
					mutators.tasks.update({
						id: taskId,
						sort_order: sortOrder,
						timestamp: Date.now(),
					}),
				);
			} catch (error) {
				console.error("[useTasks] Failed to update task sort order:", error);
				throw error;
			}
		},
		[zero],
	);

	return {
		tasks,
		createTask,
		updateTask,
		deleteTask,
		moveToStatus,
		toggleComplete,
		getTasksByStatus,
		updateSortOrder,
	};
}
