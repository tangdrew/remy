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
