/**
 * Extensions API Endpoint
 *
 * GET /api/extensions - List all extensions
 * POST /api/extensions - Create a new extension
 *
 * Manages the extension registry for the Pi runtime.
 */

import { createFileRoute } from "@tanstack/react-router";
import {
	createExtension,
	listExtensions,
} from "@/db/queries/extensions";
import { syncToolCatalog } from "@/services/tool-catalog";

export const Route = createFileRoute("/api/extensions/")({
	ssr: false,
	server: {
		handlers: {
			GET: async () => {
				try {
					const extensions = await listExtensions();
					return Response.json({ extensions });
				} catch (error) {
					console.error("[extensions] Error listing extensions:", error);
					return Response.json(
						{
							error: "Failed to list extensions",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},

			POST: async ({ request }: { request: Request }) => {
				try {
					const body = await request.json();
					const { name, description, code, createdBy } = body as {
						name: string;
						description?: string;
						code: string;
						createdBy?: string;
					};

					if (!name || !code) {
						return Response.json(
							{ error: "name and code are required" },
							{ status: 400 },
						);
					}

					// Validate name format
					if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
						return Response.json(
							{
								error:
									"Invalid extension name. Use only alphanumeric characters, dashes, and underscores.",
							},
							{ status: 400 },
						);
					}

					const extension = await createExtension({
						name,
						description,
						code,
						createdBy: createdBy || "user",
					});

					// Trigger catalog sync in background
					syncToolCatalog().catch((err) => {
						console.error("[extensions] Catalog sync failed:", err);
					});

					return Response.json({ ok: true, extension }, { status: 201 });
				} catch (error) {
					console.error("[extensions] Error creating extension:", error);

					// Handle unique constraint violation
					const errorMessage =
						error instanceof Error ? error.message : "Unknown error";
					if (errorMessage.includes("unique") || errorMessage.includes("UNIQUE")) {
						return Response.json(
							{ error: "An extension with this name already exists" },
							{ status: 409 },
						);
					}

					return Response.json(
						{
							error: "Failed to create extension",
							message: errorMessage,
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
