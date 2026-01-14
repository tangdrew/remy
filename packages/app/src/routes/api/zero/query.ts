/**
 * Zero Query API Endpoint
 *
 * Called by zero-cache when clients execute named queries.
 * Transforms query requests using our query definitions.
 */

import { mustGetQuery } from "@rocicorp/zero";
import { handleQueryRequest } from "@rocicorp/zero/server";
import { createFileRoute } from "@tanstack/react-router";
import { queries, type ZeroContext } from "@/store/zero-queries";
import { schema } from "@/store/zero-schema";

export const Route = createFileRoute("/api/zero/query")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					const bodyText = await request.text();
					console.log(
						`[zero.query] Received transform request: ${bodyText.substring(0, 500)}`,
					);

					// Create a new request with the body we consumed
					const newRequest = new Request(request.url, {
						method: request.method,
						headers: request.headers,
						body: bodyText,
					});

					// Default context (no auth yet)
					const ctx: ZeroContext = {
						userID: "app-client",
					};

					// Use Zero's handleQueryRequest to process the query
					const response = await handleQueryRequest(
						// biome-ignore lint/suspicious/noExplicitAny: Zero's complex generics
						(name: string, args: any) => {
							const query = mustGetQuery(queries, name);
							return query.fn({ args, ctx });
						},
						schema,
						newRequest,
					);

					console.log(
						`[zero.query] Transform response:`,
						JSON.stringify(response).substring(0, 500),
					);

					return Response.json(response);
				} catch (error) {
					console.error("[zero.query] Error handling query request:", error);

					return Response.json(
						[
							"transformFailed",
							{
								kind: "TransformFailed",
								origin: "server",
								reason: "internal",
								message:
									error instanceof Error ? error.message : "Unknown error",
								queryIDs: [],
							},
						],
						{ status: 500 },
					);
				}
			},
		},
	},
});
