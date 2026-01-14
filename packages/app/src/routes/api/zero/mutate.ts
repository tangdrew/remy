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
import { getDb } from "@/store/db";
import { mutators } from "@/store/zero-mutators";
import type { ZeroContext } from "@/store/zero-queries";
import { schema } from "@/store/zero-schema";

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
