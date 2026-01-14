/**
 * Server-side Mutators with Async Task Support
 *
 * Uses the createMutators pattern from Zero docs for handling async work.
 * Server mutators can push async tasks (like schedule execution) to an array,
 * which are then executed after the mutation response is ready.
 *
 * @see https://zero.rocicorp.dev/docs/mutators#notifications-and-async-work
 */

import { defineMutator, defineMutators } from "@rocicorp/zero";
import { z } from "zod";
import { executeScheduleRun } from "@/scheduler/executor";
import { mutators as clientMutators } from "./zero-mutators";

/**
 * Async task type for post-mutation work
 */
export type AsyncTask = () => Promise<void>;

/**
 * Create server mutators with async task support
 *
 * This factory function creates server-side mutators that can schedule
 * async work to be executed after the mutation completes.
 *
 * @param asyncTasks - Array to push async tasks to (executed after mutation)
 * @returns Server mutator registry
 */
export function createServerMutators(asyncTasks: AsyncTask[]) {
	return defineMutators(clientMutators, {
		scheduleRuns: {
			/**
			 * Server-side trigger mutation that schedules async execution
			 *
			 * The client-side mutation creates the run record optimistically.
			 * This server-side override additionally schedules the actual
			 * schedule execution as an async task.
			 */
			trigger: defineMutator(
				z.object({
					run_id: z.string(),
					schedule_id: z.string(),
					timestamp: z.number(),
				}),
				async ({ tx, args }) => {
					// First, run the base mutation to insert the run record
					await tx.mutate.scheduleRuns.insert({
						id: args.run_id,
						schedule_id: args.schedule_id,
						started_at: args.timestamp,
						scheduled_time: args.timestamp,
						status: "running",
						triggered_by: "manual",
						attempt_number: 1,
					});

					// Then schedule the async execution
					asyncTasks.push(async () => {
						console.log(
							`[server-mutators] Executing schedule ${args.schedule_id} (run: ${args.run_id})`,
						);
						await executeScheduleRun(args.schedule_id, args.run_id);
					});
				},
			),
		},
	});
}
