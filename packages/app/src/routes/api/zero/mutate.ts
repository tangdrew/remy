/**
 * Zero Mutate API Endpoint
 *
 * Called by zero-cache when clients execute custom mutations.
 * Executes mutations against the database using zeroDrizzle adapter.
 */

import { mustGetMutator } from "@rocicorp/zero";
import { handleMutateRequest } from "@rocicorp/zero/server";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { generateThreadPlan } from "@/agent/plan-generator";
import { threads } from "@/db/schema";
import { executeScheduleRun } from "@/scheduler/executor";
import { ensureServerInitialized } from "@/server/init";
import { getDb } from "@/store/db";
import { mutators } from "@/store/zero-mutators";
import type { ZeroContext } from "@/store/zero-queries";
import { schema } from "@/store/zero-schema";

/**
 * Track mutations that need post-processing (like triggering schedule execution)
 * We accumulate these during mutation processing and execute them after the response
 */
interface PendingScheduleTrigger {
	scheduleId: string;
	runId: string;
}

/**
 * Track assignToAI mutations that need plan generation
 */
interface PendingPlanGeneration {
	threadId: string;
	title: string;
	context?: string;
	mode: "analyze" | "auto_approve";
}

// Create ZQL database adapter for server-side mutations
// biome-ignore lint/suspicious/noExplicitAny: Zero's complex generics
let zqlDb: any = null;

function getZqlDb() {
	if (!zqlDb) {
		const drizzleDb = getDb();
		// biome-ignore lint/suspicious/noExplicitAny: Zero's complex generics with drizzle
		zqlDb = zeroDrizzle(schema, drizzleDb as any);
	}
	return zqlDb;
}

export const Route = createFileRoute("/api/zero/mutate")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				// Ensure server-side components are initialized
				await ensureServerInitialized();

				// Collect schedule triggers to execute after mutation completes
				const pendingTriggers: PendingScheduleTrigger[] = [];
				// Collect plan generation requests for assignToAI with analyze mode
				const pendingPlanGenerations: PendingPlanGeneration[] = [];

				try {
					const body = await request.json();

					// Default context (no auth yet)
					const ctx: ZeroContext = {
						userID: "app-client",
					};

					console.log("[zero.mutate] Received mutation request:", {
						clientGroupID: body.clientGroupID,
						mutationCount: body.mutations?.length ?? 0,
						userID: ctx.userID,
						mutatorsKeys: Object.keys(mutators),
						threadsKeys: mutators.threads
							? Object.keys(mutators.threads)
							: "no threads",
					});

					// Get the ZQL database adapter
					const zql = getZqlDb();

					// Extract query string params from URL
					const url = new URL(request.url);
					const queryParams: Record<string, string> = {};
					url.searchParams.forEach((value, key) => {
						queryParams[key] = value;
					});

					// Use Zero's handleMutateRequest to process mutations
					const response = await handleMutateRequest(
						zql,
						// biome-ignore lint/suspicious/noExplicitAny: Zero's complex types
						async (transact: any, mutation: any) => {
							// Convert pipe separator to dot separator for mutator lookup
							// e.g., "messages|send" -> "messages.send"
							const mutatorName = mutation.name.replace(/\|/g, ".");

							console.log("[zero.mutate] Processing mutation:", {
								type: mutation.type,
								name: mutation.name,
								mutatorName,
								id: mutation.id,
								clientID: mutation.clientID,
							});

							// Execute the mutation in a transaction
							// biome-ignore lint/suspicious/noExplicitAny: Zero's complex types
							return transact(async (tx: any) => {
								// Look up the mutator in our registry
								const mutator = mustGetMutator(mutators, mutatorName);
								console.log("[zero.mutate] Found mutator:", {
									mutatorName,
									hasFn: !!mutator?.fn,
								});

								// Execute the mutator with the transaction and args
								const args = mutation.args?.[0];
								console.log("[zero.mutate] Executing mutator with args:", args);

								try {
									await mutator.fn({
										tx,
										ctx,
										args,
									});
									console.log("[zero.mutate] Mutator executed successfully");

									// Check if this is a scheduleRuns.trigger mutation
									// If so, queue the schedule execution for after the mutation completes
									if (mutatorName === "scheduleRuns.trigger" && args) {
										pendingTriggers.push({
											scheduleId: args.schedule_id,
											runId: args.run_id,
										});
										console.log(
											`[zero.mutate] Queued schedule trigger: ${args.schedule_id} (run: ${args.run_id})`,
										);
									}

									// Check if this is a threads.assignToAI mutation that needs plan generation
									// Both "analyze" and "auto_approve" modes generate plans
									if (
										mutatorName === "threads.assignToAI" &&
										(args?.mode === "analyze" || args?.mode === "auto_approve")
									) {
										pendingPlanGenerations.push({
											threadId: args.id,
											title: args.title,
											context: args.context,
											mode: args.mode,
										});
										console.log(
											`[zero.mutate] Queued plan generation for thread: ${args.id} (mode: ${args.mode})`,
										);
									}
								} catch (err) {
									console.error("[zero.mutate] Mutator execution error:", err);
									throw err;
								}
							});
						},
						queryParams,
						body,
					);

					console.log("[zero.mutate] Mutation response:", response);

					// Fire off schedule executions asynchronously (fire-and-forget)
					// This happens AFTER the mutation response is ready but BEFORE we return
					for (const trigger of pendingTriggers) {
						console.log(
							`[zero.mutate] Triggering schedule execution: ${trigger.scheduleId} (run: ${trigger.runId})`,
						);
						// Fire and forget - don't await
						executeScheduleRun(trigger.scheduleId, trigger.runId).catch(
							(err) => {
								console.error(
									`[zero.mutate] Schedule execution failed for ${trigger.scheduleId}:`,
									err,
								);
							},
						);
					}

					// Fire off plan generation asynchronously (fire-and-forget)
					// This generates the plan for threads created with assignToAI
					// For "analyze" mode: generate plan and wait for user approval
					// For "auto_approve" mode: generate plan, auto-approve, and trigger agent run
					for (const planRequest of pendingPlanGenerations) {
						console.log(
							`[zero.mutate] Triggering plan generation for thread: ${planRequest.threadId} (mode: ${planRequest.mode})`,
						);
						// Fire and forget - don't await
						generateThreadPlan(
							planRequest.title,
							undefined,
							planRequest.context,
						)
							.then(async (plan) => {
								console.log(
									`[zero.mutate] Plan generated for thread ${planRequest.threadId} (markdown, ${plan.markdown.length} chars)`,
								);
								// Update the thread with the generated plan
								const db = getDb();
								await db
									.update(threads)
									.set({ plan, updated_at: new Date().toISOString() })
									.where(eq(threads.id, planRequest.threadId));
								console.log(
									`[zero.mutate] Plan saved to thread ${planRequest.threadId}`,
								);

								// For auto_approve: immediately approve and trigger execution
								if (planRequest.mode === "auto_approve") {
									const now = new Date().toISOString();
									await db
										.update(threads)
										.set({
											status: "active",
											plan_approved_at: now,
											updated_at: now,
										})
										.where(eq(threads.id, planRequest.threadId));

									console.log(
										`[zero.mutate] Auto-approved plan for thread ${planRequest.threadId}, triggering agent run`,
									);

									// Create messages and trigger agent run
									const { generateId } = await import("@/lib/hub-client");
									const { createMessage } = await import("@/db/queries/messages");
									const { createPart } = await import("@/db/queries/message-parts");

									const userMessageId = generateId("msg");
									const assistantMessageId = generateId("msg");
									const userPartId = generateId("part");
									const userContent = "Execute the approved plan.";

									await createMessage({
										id: userMessageId,
										threadId: planRequest.threadId,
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
										threadId: planRequest.threadId,
										role: "assistant",
										content: "",
										status: "streaming",
									});

									// Trigger the run
									const baseUrl = process.env.APP_URL || "http://localhost:3000";
									try {
										const runResponse = await fetch(
											`${baseUrl}/api/threads/${planRequest.threadId}/run`,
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
										if (!runResponse.ok) {
											console.error(
												`[zero.mutate] Failed to trigger run for auto-approved thread ${planRequest.threadId}: ${runResponse.status}`,
											);
										}
									} catch (runErr) {
										console.error(
											`[zero.mutate] Failed to trigger run for auto-approved thread ${planRequest.threadId}:`,
											runErr,
										);
									}
								}
							})
							.catch((err) => {
								console.error(
									`[zero.mutate] Plan generation failed for thread ${planRequest.threadId}:`,
									err,
								);
							});
					}

					return Response.json(response);
				} catch (error) {
					console.error(
						"[zero.mutate] Error handling mutation request:",
						error,
					);

					return Response.json(
						{
							kind: "PushFailed",
							origin: "server",
							reason: "internal",
							message: error instanceof Error ? error.message : "Unknown error",
							mutationIDs: [],
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
