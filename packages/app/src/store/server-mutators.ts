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
import { eq } from "drizzle-orm";
import { z } from "zod";
import { generateThreadPlan } from "@/agent/plan-generator";
import { getDb } from "@/db/instance";
import { tasks, threads } from "@/db/schema";
import { getObsidianPlugin } from "@/plugins/obsidian";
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
		threads: {
			/**
			 * Server-side assignToAI that triggers async plan generation
			 *
			 * The client-side mutation creates the thread optimistically.
			 * This server-side override additionally schedules plan generation
			 * when mode is "analyze".
			 */
			assignToAI: defineMutator(
				z.object({
					id: z.string(),
					taskId: z.string(),
					title: z.string(),
					context: z.string().optional(),
					mode: z.enum(["analyze", "immediate", "auto_approve"]),
					timestamp: z.number(),
				}),
				async ({ tx, args }) => {
					// First, run the base mutation to insert the thread
					const needsPlan = args.mode === "analyze" || args.mode === "auto_approve";
					await tx.mutate.threads.insert({
						id: args.id,
						task_id: args.taskId,
						title: args.title,
						status: needsPlan ? "planning" : "active",
						source_type: "orchestrator",
						assigned_at: args.timestamp,
						assigned_by: "user",
						created_at: args.timestamp,
						updated_at: args.timestamp,
					});

					// If mode needs plan generation, schedule it
					if (needsPlan) {
						asyncTasks.push(async () => {
							console.log(
								`[server-mutators] Generating plan for thread ${args.id} (mode: ${args.mode})`,
							);
							try {
								const plan = await generateThreadPlan(
									args.title,
									undefined,
									args.context,
								);

								console.log(
									`[server-mutators] Plan generated (markdown, ${plan.markdown.length} chars)`,
								);

								const db = getDb();
								await db
									.update(threads)
									.set({
										// biome-ignore lint/suspicious/noExplicitAny: JSONB field accepts any valid JSON
										plan: plan as any,
										updated_at: new Date().toISOString(),
									})
									.where(eq(threads.id, args.id));

								console.log(
									`[server-mutators] Thread ${args.id} updated with plan`,
								);

								// For auto_approve: immediately approve and trigger execution
								if (args.mode === "auto_approve") {
									const now = new Date().toISOString();
									await db
										.update(threads)
										.set({
											status: "active",
											plan_approved_at: now,
											updated_at: now,
										})
										.where(eq(threads.id, args.id));

									console.log(
										`[server-mutators] Auto-approved plan for thread ${args.id}, triggering agent run`,
									);

									// Trigger agent run via the API endpoint
									const baseUrl = process.env.APP_URL || "http://localhost:3000";
									const { generateId } = await import("@/lib/hub-client");
									const userMessageId = generateId("msg");
									const assistantMessageId = generateId("msg");
									const userPartId = generateId("part");
									const userContent = "Execute the approved plan.";

									// Create messages via Zero mutate endpoint
									const { createMessage } = await import("@/db/queries/messages");
									const { createPart } = await import("@/db/queries/message-parts");
									await createMessage({
										id: userMessageId,
										threadId: args.id,
										role: "user",
										content: "",
										status: "completed",
									});
									await createPart({
										id: userPartId,
										messageId: userMessageId,
										partIndex: 0,
										type: "text",
										status: "completed",
										content: userContent,
									});
									await createMessage({
										id: assistantMessageId,
										threadId: args.id,
										role: "assistant",
										content: "",
										status: "streaming",
									});

									// Trigger the run
									try {
										const response = await fetch(
											`${baseUrl}/api/threads/${args.id}/run`,
											{
												method: "POST",
												headers: { "Content-Type": "application/json" },
												body: JSON.stringify({
													assistantMessageId,
													userMessageId,
													userContent,
												}),
											},
										);
										if (!response.ok) {
											console.error(
												`[server-mutators] Failed to trigger run for auto-approved thread ${args.id}: ${response.status}`,
											);
										}
									} catch (err) {
										console.error(
											`[server-mutators] Failed to trigger run for auto-approved thread ${args.id}:`,
											err,
										);
									}
								}
							} catch (error) {
								console.error(
									`[server-mutators] Failed to generate plan for thread ${args.id}:`,
									error instanceof Error ? error.message : error,
								);
							}
						});
					}
				},
			),
		},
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
		tasks: {
			/**
			 * Server-side task update that triggers Obsidian write-back
			 *
			 * When a task with obsidian source is marked as done or cancelled,
			 * schedule an async write-back to update the markdown file.
			 */
			update: defineMutator(
				z.object({
					id: z.string(),
					source: z.string().optional(),
					source_id: z.string().optional(),
					title: z.string().optional(),
					description: z.string().optional(),
					status: z.string().optional(),
					priority: z.number().optional(),
					due_at: z.number().optional(),
					scheduled_at: z.number().optional(),
					project: z.string().optional(),
					tags: z.any().optional(),
					obsidian_file: z.string().optional(),
					obsidian_line: z.number().optional(),
					obsidian_checksum: z.string().optional(),
					obsidian_synced_at: z.number().optional(),
					thread_id: z.string().optional(),
					agent_actionable: z.number().optional(),
					sort_order: z.string().optional(),
					completed_at: z.number().optional(),
					timestamp: z.number(),
				}),
				async ({ tx, args }) => {
					// First, run the base mutation
					await tx.mutate.tasks.update({
						id: args.id,
						source: args.source,
						source_id: args.source_id,
						title: args.title,
						description: args.description,
						status: args.status,
						priority: args.priority,
						due_at: args.due_at,
						scheduled_at: args.scheduled_at,
						project: args.project,
						tags: args.tags,
						obsidian_file: args.obsidian_file,
						obsidian_line: args.obsidian_line,
						obsidian_checksum: args.obsidian_checksum,
						obsidian_synced_at: args.obsidian_synced_at,
						thread_id: args.thread_id,
						agent_actionable: args.agent_actionable,
						sort_order: args.sort_order,
						completed_at: args.completed_at,
						updated_at: args.timestamp,
					});

					// If status changed to done/cancelled, schedule Obsidian write-back
					if (args.status && ["done", "cancelled"].includes(args.status)) {
						asyncTasks.push(async () => {
							try {
								// Get the task to check if it has Obsidian source
								const db = getDb();
								const [task] = await db
									.select()
									.from(tasks)
									.where(eq(tasks.id, args.id))
									.limit(1);

								if (task?.obsidian_file && task?.obsidian_line) {
									const plugin = getObsidianPlugin();
									if (plugin) {
										console.log(
											`[server-mutators] Writing back task ${args.id} status to Obsidian`,
										);
										await plugin.writeBack.writeBackAndUpdateDb(
											task.id,
											task.obsidian_file,
											task.obsidian_line,
											args.status as "done" | "cancelled",
										);
									}
								}
							} catch (error) {
								console.error(
									"[server-mutators] Obsidian write-back failed:",
									error instanceof Error ? error.message : error,
								);
							}
						});
					}
				},
			),

			/**
			 * Server-side moveToStatus that triggers Obsidian write-back
			 */
			moveToStatus: defineMutator(
				z.object({
					id: z.string(),
					status: z.string(),
					scheduled_at: z.number().optional(),
					timestamp: z.number(),
				}),
				async ({ tx, args }) => {
					// First, run the base mutation
					await tx.mutate.tasks.update({
						id: args.id,
						status: args.status,
						scheduled_at: args.scheduled_at,
						updated_at: args.timestamp,
					});

					// If status changed to done/cancelled, schedule Obsidian write-back
					if (["done", "cancelled"].includes(args.status)) {
						asyncTasks.push(async () => {
							try {
								const db = getDb();
								const [task] = await db
									.select()
									.from(tasks)
									.where(eq(tasks.id, args.id))
									.limit(1);

								if (task?.obsidian_file && task?.obsidian_line) {
									const plugin = getObsidianPlugin();
									if (plugin) {
										console.log(
											`[server-mutators] Writing back task ${args.id} status to Obsidian`,
										);
										await plugin.writeBack.writeBackAndUpdateDb(
											task.id,
											task.obsidian_file,
											task.obsidian_line,
											args.status as "done" | "cancelled",
										);
									}
								}
							} catch (error) {
								console.error(
									"[server-mutators] Obsidian write-back failed:",
									error instanceof Error ? error.message : error,
								);
							}
						});
					}
				},
			),
		},
	});
}
