/**
 * Worker Tools Converter - converts worker tool definitions to AI SDK format
 *
 * Handles:
 * - Converting JSON Schema to AI SDK schema format
 * - Creating AI SDK tool definitions from worker tools
 * - Routing tool execution to workers
 * - Automatic approval based on destructiveHint annotation
 *
 * Tool Naming:
 * - Tools are exposed with their simple names (e.g., "obsidian_get-vault-diff")
 * - No worker prefix is added - the app handles routing internally
 * - If multiple workers provide the same tool, the first online worker wins
 */

import type { ToolDefinition } from "@remy/core/types/tool";
import type { Tool } from "ai";
import { jsonSchema } from "ai";
import { executeOnWorker } from "@/mcp/executor";
import { getOnlineWorkers } from "@/registry/workers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTool = Tool<any, any>;

// Re-export context functions for use by the agent
export {
	setToolExecutionContext,
	clearToolExecutionContext,
} from "@/mcp/executor";

/**
 * Tracks which worker provides each tool for routing
 */
const toolToWorkerMap = new Map<string, string>();

/**
 * Creates AI SDK tools from worker tool definitions
 *
 * Tools are exposed with their simple names (no worker prefix).
 * If multiple workers provide the same tool, the first online worker wins.
 * The app tracks which worker provides each tool for routing.
 */
export async function createWorkerTools(): Promise<Record<string, AnyTool>> {
	const tools: Record<string, AnyTool> = {};

	const workers = await getOnlineWorkers();

	// Clear the routing map and rebuild it
	toolToWorkerMap.clear();

	for (const worker of workers) {
		const workerTools = worker.tools as ToolDefinition[];

		if (!workerTools || !Array.isArray(workerTools)) {
			continue;
		}

		for (const workerTool of workerTools) {
			// Use simple tool name without worker prefix
			const toolName = workerTool.name;

			// Validate tool name against Anthropic's pattern
			const validPattern = /^[a-zA-Z0-9_-]{1,128}$/;
			if (!validPattern.test(toolName)) {
				console.error(
					`[worker-tools] INVALID tool name: "${toolName}" (worker: ${worker.id})`,
				);
				continue; // Skip invalid tool names
			}

			// Skip if another worker already provides this tool
			if (tools[toolName]) {
				console.log(
					`[worker-tools] Tool "${toolName}" already provided by ${toolToWorkerMap.get(toolName)}, skipping ${worker.id}`,
				);
				continue;
			}

			// Track which worker provides this tool
			toolToWorkerMap.set(toolName, worker.id);

			// TODO: Use needsApproval for human-in-the-loop approval flow
			// const needsApproval = workerTool.annotations?.destructiveHint === true;

			// Create tool using AI SDK's jsonSchema for dynamic schema support
			// This avoids the typing issues with Zod conversion
			const inputSchema = workerTool.inputSchema ?? {
				type: "object",
				properties: {},
			};

			// Create tool definition manually with proper typing
			const toolDef: AnyTool = {
				description: workerTool.description,
				inputSchema: jsonSchema(inputSchema),
				execute: createToolExecutor(toolName),
			};

			tools[toolName] = toolDef;
		}
	}

	return tools;
}

/**
 * Create a tool executor function for a specific tool
 * Separated out to avoid closure issues with loop variables
 */
function createToolExecutor(
	toolName: string,
): (args: Record<string, unknown>) => Promise<unknown> {
	return async (args: Record<string, unknown>) => {
		const startTime = Date.now();
		try {
			// Look up which worker provides this tool at execution time
			const workerId = toolToWorkerMap.get(toolName);
			if (!workerId) {
				console.error(
					`[worker-tools] No worker available for tool: ${toolName}`,
				);
				return { error: `No worker available for tool: ${toolName}` };
			}

			console.log(
				`[worker-tools] Executing ${toolName} on worker ${workerId}`,
			);

			const result = await executeOnWorker(
				workerId,
				toolName,
				args,
				30000 /* timeout */,
			);

			const duration = Date.now() - startTime;
			if (result.error) {
				console.error(
					`[worker-tools] Tool ${toolName} failed after ${duration}ms:`,
					result.error.message,
				);
				return { error: result.error.message };
			}

			console.log(
				`[worker-tools] Tool ${toolName} completed in ${duration}ms`,
			);
			return result.result;
		} catch (error) {
			const duration = Date.now() - startTime;
			const errorMsg =
				error instanceof Error ? error.message : "Tool execution failed";
			console.error(
				`[worker-tools] Tool ${toolName} threw error after ${duration}ms:`,
				errorMsg,
			);
			return {
				error: errorMsg,
			};
		}
	};
}

/**
 * Get the worker ID that provides a specific tool
 * Useful for debugging and monitoring
 */
export function getWorkerForTool(toolName: string): string | undefined {
	return toolToWorkerMap.get(toolName);
}

/**
 * Refreshes worker tools when workers register/unregister
 */
export async function refreshWorkerTools(): Promise<Record<string, AnyTool>> {
	return createWorkerTools();
}
