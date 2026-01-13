/**
 * Task data hook - Zero Sync integration
 * Uses Zero queries for real-time task sync across devices
 */

import { useCallback, useMemo } from "react";
import { useQuery, queries } from "../store/zero";
import type { Task as CoreTask } from "@remy/core/types/task";
import type { Task, TaskPriority, TaskQuadrant } from "../types/task";

interface CreateTaskInput {
	title: string;
	description?: string;
	dueDate?: Date;
	priority: TaskPriority;
	quadrant?: TaskQuadrant;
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
	moveToQuadrant: (taskId: string, quadrant: TaskQuadrant) => Promise<void>;
	toggleComplete: (taskId: string) => Promise<void>;
	getTasksByQuadrant: (quadrant: TaskQuadrant) => Task[];
}

// ============================================================================
// Quadrant Mapping Helpers
// ============================================================================

/**
 * Map Eisenhower quadrant to database priority/urgency
 *
 * Quadrants:
 * - do-first: Important + Urgent (high priority + due soon)
 * - schedule: Important + Not Urgent (high priority + not due soon)
 * - delegate: Not Important + Urgent (low priority + due soon)
 * - delete: Not Important + Not Urgent (low priority + not due soon)
 * - inbox: Uncategorized
 */
function quadrantToFields(quadrant: TaskQuadrant): {
	priority: number;
	status: string;
} {
	switch (quadrant) {
		case "do-first":
			return { priority: 3, status: "todo" }; // High priority
		case "schedule":
			return { priority: 3, status: "inbox" }; // High priority, scheduled
		case "delegate":
			return { priority: 1, status: "todo" }; // Low priority
		case "delete":
			return { priority: 0, status: "inbox" }; // No priority
		case "inbox":
		default:
			return { priority: 0, status: "inbox" }; // Uncategorized
	}
}

/**
 * Map database fields to Eisenhower quadrant
 * Uses priority and dueAt to determine urgency
 */
function fieldsToQuadrant(
	priority: number,
	status: string,
	dueAt: Date | null,
): TaskQuadrant {
	// Completed tasks stay in their original quadrant (not shown in matrix)
	if (status === "done" || status === "cancelled") {
		return "inbox"; // Default for completed
	}

	// Determine urgency based on due date
	const isUrgent = dueAt ? dueAt.getTime() - Date.now() < 7 * 24 * 60 * 60 * 1000 : false; // Due within 7 days

	// Map based on importance (priority) and urgency (due date)
	const isImportant = priority >= 2; // Medium or high priority

	if (isImportant && isUrgent) return "do-first";
	if (isImportant && !isUrgent) return "schedule";
	if (!isImportant && isUrgent) return "delegate";
	if (!isImportant && !isUrgent) return "delete";

	return "inbox"; // Default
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
 * Convert Core Task to App Task (with quadrant)
 */
function convertToAppTask(coreTask: CoreTask): Task {
	return {
		id: coreTask.id,
		title: coreTask.title,
		description: coreTask.description || undefined,
		dueDate: coreTask.dueAt || undefined,
		priority: numberToTaskPriority(coreTask.priority),
		quadrant: fieldsToQuadrant(coreTask.priority, coreTask.status, coreTask.dueAt),
		tags: coreTask.tags || [],
		agentActionable: coreTask.agentActionable,
		completed: coreTask.status === "done",
		createdAt: coreTask.createdAt,
	};
}

export function useTasks(): UseTasksReturn {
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
			const quadrantFields = quadrantToFields(input.quadrant || "inbox");

			try {
				// Call hub API to create task
				const hubUrl =
					import.meta.env.VITE_HUB_URL || "http://localhost:4848";
				const response = await fetch(`${hubUrl}/tasks`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						title: input.title,
						description: input.description,
						status: quadrantFields.status,
						priority: taskPriorityToNumber(input.priority),
						dueAt: input.dueDate,
						tags: input.tags || [],
						agentActionable: input.agentActionable || false,
						source: "web",
					}),
				});

				if (!response.ok) {
					throw new Error(`Failed to create task: ${response.statusText}`);
				}

				const result = await response.json();
				const coreTask = result.task ?? result.data ?? result;

				// Convert to app task format
				return convertToAppTask({
					...coreTask,
					dueAt: coreTask.dueAt ? new Date(coreTask.dueAt) : null,
					scheduledAt: coreTask.scheduledAt
						? new Date(coreTask.scheduledAt)
						: null,
					obsidianSyncedAt: coreTask.obsidianSyncedAt
						? new Date(coreTask.obsidianSyncedAt)
						: null,
					completedAt: coreTask.completedAt
						? new Date(coreTask.completedAt)
						: null,
					createdAt: new Date(coreTask.createdAt),
					updatedAt: new Date(coreTask.updatedAt),
				});
			} catch (error) {
				console.error("[useTasks] Failed to create task:", error);
				throw error;
			}
		},
		[],
	);

	const updateTask = useCallback(async (taskId: string, updates: UpdateTaskInput) => {
		try {
			const hubUrl =
				import.meta.env.VITE_HUB_URL || "http://localhost:4848";
			const updateData: any = {};

			if (updates.title !== undefined) updateData.title = updates.title;
			if (updates.description !== undefined)
				updateData.description = updates.description;
			if (updates.dueDate !== undefined) updateData.dueAt = updates.dueDate;
			if (updates.priority !== undefined)
				updateData.priority = taskPriorityToNumber(updates.priority);
			if (updates.tags !== undefined) updateData.tags = updates.tags;
			if (updates.agentActionable !== undefined)
				updateData.agentActionable = updates.agentActionable;
			if (updates.completed !== undefined) {
				updateData.status = updates.completed ? "done" : "todo";
			}

			const response = await fetch(`${hubUrl}/tasks/${taskId}`, {
				method: "PATCH",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(updateData),
			});

			if (!response.ok) {
				throw new Error(`Failed to update task: ${response.statusText}`);
			}
		} catch (error) {
			console.error("[useTasks] Failed to update task:", error);
			throw error;
		}
	}, []);

	const deleteTask = useCallback(async (taskId: string) => {
		try {
			const hubUrl =
				import.meta.env.VITE_HUB_URL || "http://localhost:4848";
			const response = await fetch(`${hubUrl}/tasks/${taskId}`, {
				method: "DELETE",
				headers: {
					"Content-Type": "application/json",
				},
			});

			if (!response.ok) {
				throw new Error(`Failed to delete task: ${response.statusText}`);
			}
		} catch (error) {
			console.error("[useTasks] Failed to delete task:", error);
			throw error;
		}
	}, []);

	const moveToQuadrant = useCallback(
		async (taskId: string, quadrant: TaskQuadrant) => {
			const quadrantFields = quadrantToFields(quadrant);
			try {
				const hubUrl =
					import.meta.env.VITE_HUB_URL || "http://localhost:4848";
				const response = await fetch(`${hubUrl}/tasks/${taskId}`, {
					method: "PATCH",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						priority: quadrantFields.priority,
						status: quadrantFields.status,
					}),
				});

				if (!response.ok) {
					throw new Error(
						`Failed to move task to quadrant: ${response.statusText}`,
					);
				}
			} catch (error) {
				console.error("[useTasks] Failed to move task to quadrant:", error);
				throw error;
			}
		},
		[],
	);

	const toggleComplete = useCallback(
		async (taskId: string) => {
			const task = tasks.find((t) => t.id === taskId);
			if (!task) return;

			try {
				const hubUrl =
					import.meta.env.VITE_HUB_URL || "http://localhost:4848";
				const response = await fetch(`${hubUrl}/tasks/${taskId}`, {
					method: "PATCH",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						status: task.completed ? "todo" : "done",
					}),
				});

				if (!response.ok) {
					throw new Error(
						`Failed to toggle task completion: ${response.statusText}`,
					);
				}
			} catch (error) {
				console.error("[useTasks] Failed to toggle task completion:", error);
				throw error;
			}
		},
		[tasks],
	);

	const getTasksByQuadrant = useCallback(
		(quadrant: TaskQuadrant): Task[] => {
			return tasks.filter((task) => task.quadrant === quadrant);
		},
		[tasks],
	);

	return {
		tasks,
		createTask,
		updateTask,
		deleteTask,
		moveToQuadrant,
		toggleComplete,
		getTasksByQuadrant,
	};
}
