/**
 * Extension Detail API Endpoint
 *
 * GET /api/extensions/:extensionId - Get extension details
 * PATCH /api/extensions/:extensionId - Update extension
 * DELETE /api/extensions/:extensionId - Delete extension
 *
 * Manages individual extensions.
 */

import { createFileRoute } from "@tanstack/react-router";
import {
	getExtension,
	updateExtension,
	deleteExtension,
} from "@/db/queries/extensions";
import { syncToolCatalog } from "@/services/tool-catalog";

export const Route = createFileRoute("/api/extensions/$extensionId")({
	ssr: false,
	server: {
		handlers: {
			GET: async ({
				params,
			}: {
				params: { extensionId: string };
			}) => {
				try {
					const { extensionId } = params;
					const extension = await getExtension(extensionId);

					if (!extension) {
						return Response.json(
							{ error: "Extension not found" },
							{ status: 404 },
						);
					}

					return Response.json({ extension });
				} catch (error) {
					console.error("[extensions] Error getting extension:", error);
					return Response.json(
						{
							error: "Failed to get extension",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},

			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: { extensionId: string };
			}) => {
				try {
					const { extensionId } = params;
					const extension = await getExtension(extensionId);

					if (!extension) {
						return Response.json(
							{ error: "Extension not found" },
							{ status: 404 },
						);
					}

					const body = await request.json();
					const { name, description, code, enabled } = body as {
						name?: string;
						description?: string;
						code?: string;
						enabled?: boolean;
					};

					// Validate name format if provided
					if (name && !/^[a-zA-Z0-9_-]+$/.test(name)) {
						return Response.json(
							{
								error:
									"Invalid extension name. Use only alphanumeric characters, dashes, and underscores.",
							},
							{ status: 400 },
						);
					}

					const updates: Record<string, unknown> = {};
					if (name !== undefined) updates.name = name;
					if (description !== undefined) updates.description = description;
					if (code !== undefined) {
						updates.code = code;
						updates.version = extension.version + 1;
					}
					if (enabled !== undefined) updates.enabled = enabled;

					await updateExtension(extensionId, updates);

					console.log(
						`[extensions] Updated extension ${extensionId} (${extension.name})`,
					);

					// Trigger catalog sync in background
					syncToolCatalog().catch((err) => {
						console.error("[extensions] Catalog sync failed:", err);
					});

					return Response.json({ ok: true });
				} catch (error) {
					console.error("[extensions] Error updating extension:", error);
					return Response.json(
						{
							error: "Failed to update extension",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},

			DELETE: async ({
				params,
			}: {
				params: { extensionId: string };
			}) => {
				try {
					const { extensionId } = params;
					const extension = await getExtension(extensionId);

					if (!extension) {
						return Response.json(
							{ error: "Extension not found" },
							{ status: 404 },
						);
					}

					await deleteExtension(extensionId);

					// Also try to remove the file from disk
					try {
						const fs = await import("node:fs/promises");
						const extPath = `${process.env.HOME}/.remy/extensions/${extension.name}.ts`;
						await fs.unlink(extPath);
					} catch {
						// File may not exist on disk, that's fine
					}

					console.log(
						`[extensions] Deleted extension ${extensionId} (${extension.name})`,
					);

					// Trigger catalog sync in background
					syncToolCatalog().catch((err) => {
						console.error("[extensions] Catalog sync failed:", err);
					});

					return Response.json({ ok: true });
				} catch (error) {
					console.error("[extensions] Error deleting extension:", error);
					return Response.json(
						{
							error: "Failed to delete extension",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
