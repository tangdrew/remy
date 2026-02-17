/**
 * Tool Catalog Sync Service
 *
 * Syncs tool information from the runtime (worker tools + core tools + extension tools)
 * into the persisted `tool_registry` table. This table serves as the single source of
 * truth for the UI tool inventory.
 *
 * Sync is triggered:
 * - On session startup (before prompt)
 * - On extension reload
 * - When workers register/unregister
 */

import { eq, notInArray } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { toolRegistry } from "@/db/schema";
import { getAllRegisteredTools, getWorkerForTool, getToolDefinition } from "@/pi/tool-runtime";

/**
 * Core tool names (built-in tools that are not from workers or extensions)
 */
const CORE_TOOL_NAMES = new Set([
	"read_plan",
	"update_plan",
	"request_user_input",
	"create_thread",
	"switch_thread",
	"create_extension",
]);

/**
 * Determine the source type for a tool
 */
function getToolSource(toolName: string): "worker" | "extension" | "core" {
	if (getWorkerForTool(toolName)) {
		return "worker";
	}
	if (CORE_TOOL_NAMES.has(toolName)) {
		return "core";
	}
	return "extension";
}

/**
 * Sync all registered tools to the tool_registry table.
 *
 * Performs an upsert for each tool and removes stale entries
 * that are no longer provided by any runtime source.
 */
export async function syncToolCatalog(): Promise<void> {
	const allTools = getAllRegisteredTools();

	if (allTools.size === 0) {
		console.log("[tool-catalog] No tools to sync");
		return;
	}

	const db = getDb();
	const now = new Date().toISOString();

	const activeToolNames: string[] = [];

	for (const [name, tool] of allTools) {
		activeToolNames.push(name);
		const source = getToolSource(name);
		const toolDef = getToolDefinition(name);

		try {
			// Upsert via delete + insert
			await db.delete(toolRegistry).where(eq(toolRegistry.name, name));
			await db.insert(toolRegistry).values({
				name,
				label: tool.label || name,
				description: tool.description || "",
				parameters_json: tool.parameters
					? JSON.parse(JSON.stringify(tool.parameters))
					: null,
				source,
				annotations: toolDef?.annotations
					? JSON.parse(JSON.stringify(toolDef.annotations))
					: null,
				enabled_default: true,
				updated_at: now,
			});
		} catch (error) {
			console.error(`[tool-catalog] Failed to upsert tool "${name}":`, error);
		}
	}

	// Remove stale tools that are no longer registered
	try {
		if (activeToolNames.length > 0) {
			await db
				.delete(toolRegistry)
				.where(notInArray(toolRegistry.name, activeToolNames));
		}
	} catch (error) {
		console.error("[tool-catalog] Failed to clean stale tools:", error);
	}

	console.log(
		`[tool-catalog] Synced ${activeToolNames.length} tools to registry`,
	);
}
