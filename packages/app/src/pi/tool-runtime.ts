/**
 * Tool Runtime Service
 *
 * Central service for managing all tools (extensions + worker proxy tools).
 * Single source of truth for:
 * - Building the tool list for Pi sessions
 * - Maintaining tool-to-worker routing
 * - Wrapping tool execution with permission checks
 * - Computing active tools per thread
 *
 * All tools flow through this service before reaching Pi.
 */

import type { ToolDefinition } from "@remy/core/types/tool";
import { executeOnWorker } from "@/mcp/executor";
import { getOnlineWorkers } from "@/registry/workers";
import {
	checkPermission,
	getToolAccessLevel,
	type PermissionCheckContext,
} from "@/services/permissions";
import { getToolExecutionContext } from "@/mcp/executor";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import { jsonSchemaToTypeBox } from "@/pi/tool-adapter";
import type { PiToolDefinition } from "@/agent/worker-tools";

/** Maximum characters for a single tool output before truncation */
const MAX_TOOL_OUTPUT_CHARS = 30_000;

// ============================================================================
// ROUTING MAPS
// ============================================================================

/**
 * Tracks which worker provides each tool for routing
 */
const toolToWorkerMap = new Map<string, string>();

/**
 * Tracks tool definitions for permission checks (annotations)
 */
const toolDefinitionsMap = new Map<string, ToolDefinition>();

/**
 * All registered tools (worker + core + extension) by name
 */
const allToolsMap = new Map<string, PiToolDefinition>();

// ============================================================================
// WORKER PROXY TOOLS
// ============================================================================

/**
 * Build Pi ToolDefinitions from all online worker tools.
 *
 * Tools are exposed with their simple names (no worker prefix).
 * If multiple workers provide the same tool, the first online worker wins.
 */
export async function buildWorkerProxyTools(): Promise<PiToolDefinition[]> {
	const tools: PiToolDefinition[] = [];
	const workers = await getOnlineWorkers();

	// Clear the routing maps and rebuild
	toolToWorkerMap.clear();
	toolDefinitionsMap.clear();

	const seenNames = new Set<string>();

	for (const worker of workers) {
		const workerTools = worker.tools as ToolDefinition[];
		if (!workerTools || !Array.isArray(workerTools)) continue;

		for (const workerTool of workerTools) {
			const toolName = workerTool.name;

			// Validate tool name against Anthropic's pattern
			const validPattern = /^[a-zA-Z0-9_-]{1,128}$/;
			if (!validPattern.test(toolName)) {
				console.error(
					`[tool-runtime] INVALID tool name: "${toolName}" (worker: ${worker.id})`,
				);
				continue;
			}

			// Skip if another worker already provides this tool
			if (seenNames.has(toolName)) {
				console.log(
					`[tool-runtime] Tool "${toolName}" already provided by ${toolToWorkerMap.get(toolName)}, skipping ${worker.id}`,
				);
				continue;
			}

			// Track routing
			toolToWorkerMap.set(toolName, worker.id);
			toolDefinitionsMap.set(toolName, workerTool);
			seenNames.add(toolName);

			// Convert JSON Schema to TypeBox for Pi
			const inputSchema = workerTool.inputSchema ?? {
				type: "object",
				properties: {},
			};
			const typeBoxSchema = jsonSchemaToTypeBox(inputSchema);

			tools.push({
				name: toolName,
				label: toolName,
				description: workerTool.description || "",
				parameters: typeBoxSchema,
				execute: createWorkerToolExecutor(toolName),
			});
		}
	}

	return tools;
}

/**
 * Create an executor that routes tool calls to workers with permission checks
 */
function createWorkerToolExecutor(toolName: string): PiToolDefinition["execute"] {
	return async (_toolCallId, params, _signal, _onUpdate, _ctx) => {
		const startTime = Date.now();
		const args = params as Record<string, unknown>;

		// Permission gate
		const permResult = await runPermissionGate(toolName, args);
		if (permResult) return permResult;

		try {
			const workerId = toolToWorkerMap.get(toolName);
			if (!workerId) {
				console.error(`[tool-runtime] No worker available for tool: ${toolName}`);
				return {
					content: [{ type: "text", text: `No worker available for tool: ${toolName}` }],
					isError: true,
				};
			}

			console.log(`[tool-runtime] Executing ${toolName} on worker ${workerId}`);

			const result = await executeOnWorker(workerId, toolName, args, 30000);

			const duration = Date.now() - startTime;
			if (result.error) {
				console.error(
					`[tool-runtime] Tool ${toolName} failed after ${duration}ms:`,
					result.error.message,
				);
				return {
					content: [{ type: "text", text: result.error.message }],
					isError: true,
				};
			}

			console.log(`[tool-runtime] Tool ${toolName} completed in ${duration}ms`);
			let resultStr = typeof result.result === "string"
				? result.result
				: JSON.stringify(result.result);

			if (resultStr.length > MAX_TOOL_OUTPUT_CHARS) {
				const originalLength = resultStr.length;
				resultStr = `${resultStr.slice(0, MAX_TOOL_OUTPUT_CHARS)}\n\n[Output truncated: ${originalLength} chars total, showing first ${MAX_TOOL_OUTPUT_CHARS}]`;
				console.log(`[tool-runtime] Truncated ${toolName} output: ${originalLength} → ${MAX_TOOL_OUTPUT_CHARS} chars`);
			}

			return {
				content: [{ type: "text", text: resultStr }],
			};
		} catch (error) {
			const duration = Date.now() - startTime;
			const errorMsg = error instanceof Error ? error.message : "Tool execution failed";
			console.error(
				`[tool-runtime] Tool ${toolName} threw error after ${duration}ms:`,
				errorMsg,
			);
			return {
				content: [{ type: "text", text: errorMsg }],
				isError: true,
			};
		}
	};
}

// ============================================================================
// PERMISSION GATE
// ============================================================================

/**
 * Wrap a tool's execute function with the permission gate.
 * Returns a new PiToolDefinition with gated execute.
 */
export function wrapWithPermissionGate(tool: PiToolDefinition): PiToolDefinition {
	const originalExecute = tool.execute;
	return {
		...tool,
		execute: async (toolCallId, params, signal, onUpdate, ctx) => {
			const args = params as Record<string, unknown>;
			const permResult = await runPermissionGate(tool.name, args);
			if (permResult) return permResult;
			return originalExecute(toolCallId, params, signal, onUpdate, ctx);
		},
	};
}

/**
 * Run the permission gate for a tool call.
 * Returns an error result if blocked, or null if allowed.
 */
async function runPermissionGate(
	toolName: string,
	args: Record<string, unknown>,
): Promise<{ content: Array<{ type: string; text: string }>; isError: boolean } | null> {
	const execContext = getToolExecutionContext();
	if (!execContext) return null;

	const toolDef = toolDefinitionsMap.get(toolName);
	const permContext: PermissionCheckContext = {
		threadId: execContext.threadId,
		toolName,
		toolArgs: args,
		partId: `${execContext.messageId}_${execContext.nextPartIndex}`,
		toolDefinition: toolDef,
	};

	const result = await checkPermission(permContext);

	if (!result.allowed) {
		if (result.reason === "disabled") {
			console.log(`[tool-runtime] Tool ${toolName} is disabled, rejecting`);
			return {
				content: [{
					type: "text",
					text: `Tool "${toolName}" is disabled. It cannot be used in this context.`,
				}],
				isError: true,
			};
		}

		if (result.reason === "needs_approval") {
			console.log(
				`[tool-runtime] Tool ${toolName} needs approval (${result.approvalId}), setting thread to waiting`,
			);

			try {
				const db = getDb();
				await db
					.update(threads)
					.set({
						status: "waiting",
						waiting_reason: `Approve tool: ${toolName}`,
						waiting_type: "approval",
						waiting_since: new Date().toISOString(),
						updated_at: new Date().toISOString(),
					})
					.where(eq(threads.id, execContext.threadId));
			} catch (e) {
				console.error(`[tool-runtime] Failed to set thread waiting state:`, e);
			}

			return {
				content: [{
					type: "text",
					text: `Tool "${toolName}" requires user approval before execution. Approval request has been created. Please wait for the user to approve or deny this action.`,
				}],
				isError: true,
			};
		}
	}

	return null;
}

// ============================================================================
// ACTIVE TOOLS FOR THREAD
// ============================================================================

/**
 * Get the list of active tool names for a thread.
 *
 * Computes via:
 * 1. Thread-level tool_config
 * 2. Global tool defaults
 * 3. Smart defaults based on annotations
 *
 * Returns the names of tools that are NOT disabled.
 */
export async function getActiveToolNames(
	threadId: string,
	availableToolNames: string[],
): Promise<string[]> {
	const activeNames: string[] = [];

	for (const toolName of availableToolNames) {
		const toolDef = toolDefinitionsMap.get(toolName);
		const accessLevel = await getToolAccessLevel(threadId, toolName, toolDef);
		if (accessLevel !== "disabled") {
			activeNames.push(toolName);
		}
	}

	return activeNames;
}

// ============================================================================
// COMBINED TOOL BUILDING
// ============================================================================

/**
 * Build the complete tool set for a Pi session.
 *
 * Combines:
 * - Worker proxy tools (from online workers)
 * - Core tools (plan step, thread control, extension)
 * - Extension tools (from Pi extension system - handled by Pi itself)
 *
 * All tools are permission-gated.
 */
export async function buildToolsForSession(
	coreTools: PiToolDefinition[],
): Promise<{
	tools: PiToolDefinition[];
	workerToolNames: Set<string>;
}> {
	// Build worker proxy tools
	const workerTools = await buildWorkerProxyTools();
	const workerToolNames = new Set(workerTools.map((t) => t.name));

	// Register all tools in the master map
	allToolsMap.clear();
	for (const tool of workerTools) {
		allToolsMap.set(tool.name, tool);
	}

	// Wrap core tools with permission gate and register
	const gatedCoreTools = coreTools.map((tool) => {
		const gated = wrapWithPermissionGate(tool);
		allToolsMap.set(tool.name, gated);
		return gated;
	});

	// Worker tools already have permission gate built into their executor
	const allTools = [...workerTools, ...gatedCoreTools];

	console.log(
		`[tool-runtime] Built ${allTools.length} tools: ${workerTools.length} worker + ${gatedCoreTools.length} core`,
	);

	return { tools: allTools, workerToolNames };
}

/**
 * Filter tools to only active ones for a specific thread.
 */
export async function filterToolsForThread(
	threadId: string,
	tools: PiToolDefinition[],
): Promise<PiToolDefinition[]> {
	const allNames = tools.map((t) => t.name);
	const activeNames = await getActiveToolNames(threadId, allNames);
	const activeSet = new Set(activeNames);
	return tools.filter((t) => activeSet.has(t.name));
}

// ============================================================================
// TOOL LOOKUP
// ============================================================================

/**
 * Get the worker ID that provides a specific tool
 */
export function getWorkerForTool(toolName: string): string | undefined {
	return toolToWorkerMap.get(toolName);
}

/**
 * Get the tool definition for a specific tool (for permissions)
 */
export function getToolDefinition(toolName: string): ToolDefinition | undefined {
	return toolDefinitionsMap.get(toolName);
}

/**
 * Check if a tool is a worker tool
 */
export function isWorkerTool(toolName: string): boolean {
	return toolToWorkerMap.has(toolName);
}

/**
 * Get all registered tools (for catalog sync)
 */
export function getAllRegisteredTools(): Map<string, PiToolDefinition> {
	return new Map(allToolsMap);
}
