/**
 * Task Cleanup Scheduled Function
 *
 * Removes completed and cancelled tasks older than a specified number of days.
 */

import { and, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { tasks } from "@/db/schema";
import type { ScheduledFunction } from "./registry";

export interface TaskCleanupConfig {
	olderThanDays?: number;
	statuses?: string[];
}

export interface TaskCleanupResult {
	deletedCount: number;
	statuses: string[];
	olderThanDays: number;
}

export const taskCleanupFunction: ScheduledFunction<
	TaskCleanupConfig,
	TaskCleanupResult
> = {
	name: "tasks.cleanup",
	description:
		"Remove completed and cancelled tasks older than specified days",
	configSchema: {
		type: "object",
		properties: {
			olderThanDays: { type: "number", default: 30 },
			statuses: {
				type: "array",
				items: { type: "string" },
				default: ["done", "cancelled"],
			},
		},
	},
	handler: async (config?: TaskCleanupConfig): Promise<TaskCleanupResult> => {
		const olderThanDays = config?.olderThanDays ?? 30;
		const statuses = config?.statuses ?? ["done", "cancelled"];

		const db = getDb();
		const cutoffDate = new Date();
		cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

		console.log(
			`[tasks.cleanup] Deleting tasks with status in [${statuses.join(", ")}] older than ${olderThanDays} days (before ${cutoffDate.toISOString()})`,
		);

		const result = await db
			.delete(tasks)
			.where(
				and(
					inArray(tasks.status, statuses),
					lt(tasks.completed_at, cutoffDate.toISOString()),
				),
			)
			.returning({ id: tasks.id });

		const deletedCount = result.length;

		console.log(`[tasks.cleanup] Deleted ${deletedCount} tasks`);

		return {
			deletedCount,
			statuses,
			olderThanDays,
		};
	},
};
