/**
 * Permission Service
 *
 * Implements the two-layer permission system:
 * - Layer 1: Tool-level permissions (disabled | approval | auto)
 * - Layer 2: Resource-level permissions (filesystem paths, commands, etc.)
 *
 * Permission cascade: thread config → global config → smart defaults
 */

import { resolve, relative, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { settings, threads, approvals } from "@/db/schema";
import { createApproval, findThreadApproval } from "@/db/queries/approvals";
import type {
	ToolAccessLevel,
	ToolConfig,
	PermissionConfig,
	ResourcePermissions,
	RememberScope,
} from "@/types/tool";
import type { ToolDefinition } from "@remy/core/types/tool";

/**
 * Result of a permission check
 */
export type PermissionCheckResult =
	| { allowed: true }
	| { allowed: false; reason: "disabled" }
	| { allowed: false; reason: "needs_approval"; approvalId?: string };

/**
 * Context for a tool permission check
 */
export interface PermissionCheckContext {
	threadId: string;
	toolName: string;
	toolArgs: Record<string, unknown>;
	partId: string;
	toolDefinition?: ToolDefinition;
}

/**
 * Get the global permission config from settings
 */
async function getGlobalPermissionConfig(): Promise<PermissionConfig | null> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(settings)
		.where(eq(settings.key, "permission_config"))
		.limit(1);
	return row ? (row.value as PermissionConfig) : null;
}

/**
 * Get the global tool defaults from settings
 */
async function getGlobalToolDefaults(): Promise<ToolConfig | null> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(settings)
		.where(eq(settings.key, "tool_defaults"))
		.limit(1);
	return row ? (row.value as ToolConfig) : null;
}

/**
 * Get thread-level tool config
 */
async function getThreadToolConfig(
	threadId: string,
): Promise<ToolConfig | null> {
	const db = getDb();
	const [row] = await db
		.select({ tool_config: threads.tool_config })
		.from(threads)
		.where(eq(threads.id, threadId))
		.limit(1);
	return row?.tool_config ? (row.tool_config as ToolConfig) : null;
}

/**
 * Core tool names that should always auto-approve (no user approval needed).
 * These are internal tools used for plan tracking, thread control, etc.
 */
const CORE_AUTO_TOOLS = new Set([
	"read_plan",
	"update_plan",
	"request_user_input",
	"habit_checkin",
	"spawn_thread",
	"resolve_thread",
	"install_extension",
]);

/**
 * Determine smart default access level based on tool annotations.
 *
 * Cascade:
 * 1. Core tools → always auto
 * 2. readOnlyHint: true → auto
 * 3. destructiveHint: true → approval
 * 4. Has annotations but neither → auto (not destructive, so safe)
 * 5. No annotations (unknown tools) → approval (conservative default)
 */
function getSmartDefault(
	toolDefinition?: ToolDefinition,
	toolName?: string,
): ToolAccessLevel {
	// Core tools always auto-approve
	if (toolName && CORE_AUTO_TOOLS.has(toolName)) {
		return "auto";
	}

	if (!toolDefinition?.annotations) {
		// Unknown tools with no annotations → require approval (conservative)
		return "approval";
	}

	if (toolDefinition.annotations.readOnlyHint === true) {
		return "auto";
	}

	if (toolDefinition.annotations.destructiveHint === true) {
		return "approval";
	}

	// Tool has annotations but is neither readOnly nor destructive → auto
	return "auto";
}

/**
 * Resolve the effective access level for a tool using the cascade:
 * thread config → global defaults → smart defaults
 */
export async function getToolAccessLevel(
	threadId: string,
	toolName: string,
	toolDefinition?: ToolDefinition,
): Promise<ToolAccessLevel> {
	// 1. Check thread-level config
	const threadConfig = await getThreadToolConfig(threadId);
	if (threadConfig?.[toolName]) {
		return threadConfig[toolName];
	}

	// 2. Check global defaults
	const globalDefaults = await getGlobalToolDefaults();
	if (globalDefaults?.[toolName]) {
		return globalDefaults[toolName];
	}

	// 3. Check global permission config
	const permConfig = await getGlobalPermissionConfig();
	if (permConfig?.tools?.[toolName]) {
		return permConfig.tools[toolName];
	}

	// 4. Smart defaults based on annotations
	return getSmartDefault(toolDefinition, toolName);
}

/**
 * Get merged resource permissions for a tool (thread + global)
 */
async function getResourcePermissions(
	threadId: string,
	toolName: string,
): Promise<ResourcePermissions> {
	const permConfig = await getGlobalPermissionConfig();
	const globalPerms = permConfig?.resources?.[toolName] || {};

	// Thread-level resource permissions could come from thread's tool_config
	// For now, just use global. Thread-level resource perms can be added later.
	return globalPerms;
}

/**
 * Expand ~ to home directory
 */
function expandHome(p: string): string {
	if (p.startsWith("~/") || p === "~") {
		return p.replace("~", homedir());
	}
	return p;
}

/**
 * Check if a requested path is within any of the allowed paths
 */
export function isPathAllowed(
	requestedPath: string,
	allowedPaths: string[],
): boolean {
	if (allowedPaths.length === 0) {
		return false;
	}
	const resolved = resolve(expandHome(requestedPath));
	for (const allowed of allowedPaths) {
		const resolvedAllowed = resolve(expandHome(allowed));
		const rel = relative(resolvedAllowed, resolved);
		if (!rel.startsWith("..") && !isAbsolute(rel)) {
			return true;
		}
	}
	return false;
}

/**
 * Known filesystem tool names and the argument keys that contain paths
 */
const FS_TOOL_PATH_ARGS: Record<string, string> = {
	fs_read: "path",
	fs_write: "path",
	fs_edit: "path",
	fs_list: "path",
	fs_search: "path",
};

/**
 * Extract the filesystem path from tool arguments, if this is a filesystem tool
 */
function extractPathFromArgs(
	toolName: string,
	args: Record<string, unknown>,
): string | null {
	const pathKey = FS_TOOL_PATH_ARGS[toolName];
	if (!pathKey) return null;
	const path = args[pathKey];
	return typeof path === "string" ? path : null;
}

/**
 * Check permissions for a tool call
 *
 * Returns whether the call is allowed, needs approval, or is disabled.
 * If approval is needed, creates an approval record and returns its ID.
 */
export async function checkPermission(
	ctx: PermissionCheckContext,
): Promise<PermissionCheckResult> {
	const { threadId, toolName, toolArgs, partId, toolDefinition } = ctx;

	// 1. Check tool-level access
	const accessLevel = await getToolAccessLevel(
		threadId,
		toolName,
		toolDefinition,
	);

	if (accessLevel === "disabled") {
		return { allowed: false, reason: "disabled" };
	}

	if (accessLevel === "auto") {
		// Still check resource permissions for auto tools
		return checkResourcePermission(ctx);
	}

	// accessLevel === 'approval'
	// Check if we have a saved approval for this thread+tool
	const savedApproval = await findThreadApproval(threadId, toolName);
	if (savedApproval) {
		// Thread-level approval exists, but still check resource permissions
		return checkResourcePermission(ctx);
	}

	// No saved approval — need user decision
	const requestedPaths = extractPathFromArgs(toolName, toolArgs);
	const approval = await createApproval({
		threadId,
		partId,
		tool: toolName,
		arguments: toolArgs,
		summary: buildSummary(toolName, toolArgs),
		requestedPaths: requestedPaths ? [requestedPaths] : undefined,
	});

	return {
		allowed: false,
		reason: "needs_approval",
		approvalId: approval.id,
	};
}

/**
 * Check resource-level permissions (paths, commands)
 */
async function checkResourcePermission(
	ctx: PermissionCheckContext,
): Promise<PermissionCheckResult> {
	const { threadId, toolName, toolArgs, partId } = ctx;

	// Check filesystem path permissions
	const requestedPath = extractPathFromArgs(toolName, toolArgs);
	if (requestedPath) {
		const perms = await getResourcePermissions(threadId, toolName);
		if (perms.allowedPaths && perms.allowedPaths.length > 0) {
			if (!isPathAllowed(requestedPath, perms.allowedPaths)) {
				// Path not in allowlist — need approval
				const approval = await createApproval({
					threadId,
					partId,
					tool: toolName,
					arguments: toolArgs,
					summary: `Access to path: ${requestedPath}`,
					requestedPaths: [requestedPath],
				});
				return {
					allowed: false,
					reason: "needs_approval",
					approvalId: approval.id,
				};
			}
		}
		// No allowedPaths configured = no path restriction enforced
	}

	return { allowed: true };
}

/**
 * Build a human-readable summary of a tool call for approval prompts
 */
function buildSummary(
	toolName: string,
	args: Record<string, unknown>,
): string {
	const path = extractPathFromArgs(toolName, args);
	if (path) {
		return `${toolName}: ${path}`;
	}
	return toolName;
}

/**
 * Save an approval decision and optionally persist the permission
 */
export async function saveApprovalDecision(
	approvalId: string,
	decision: "approved" | "denied",
	rememberScope: RememberScope,
	decidedBy?: string,
): Promise<void> {
	const db = getDb();

	// Update the approval record
	await db
		.update(approvals)
		.set({
			status: decision,
			decided_by: decidedBy || "user",
			decided_at: new Date().toISOString(),
			remember_scope: rememberScope,
		})
		.where(eq(approvals.id, approvalId));

	if (decision !== "approved") return;

	// Get the approval to know the tool and thread
	const [approval] = await db
		.select()
		.from(approvals)
		.where(eq(approvals.id, approvalId))
		.limit(1);

	if (!approval) return;

	// Persist based on remember scope
	if (rememberScope === "thread") {
		// Save to thread's tool_config
		const [thread] = await db
			.select({ tool_config: threads.tool_config })
			.from(threads)
			.where(eq(threads.id, approval.thread_id))
			.limit(1);

		const currentConfig = (thread?.tool_config as ToolConfig) || {};
		const updatedConfig = { ...currentConfig, [approval.tool]: "auto" as const };

		await db
			.update(threads)
			.set({
				tool_config: updatedConfig,
				updated_at: new Date().toISOString(),
			})
			.where(eq(threads.id, approval.thread_id));
	} else if (rememberScope === "global") {
		// Save to global tool_defaults
		const [existing] = await db
			.select()
			.from(settings)
			.where(eq(settings.key, "tool_defaults"))
			.limit(1);

		const currentDefaults = (existing?.value as ToolConfig) || {};
		const updatedDefaults = {
			...currentDefaults,
			[approval.tool]: "auto" as const,
		};

		if (existing) {
			await db
				.update(settings)
				.set({
					value: updatedDefaults,
					updated_at: new Date().toISOString(),
				})
				.where(eq(settings.key, "tool_defaults"));
		} else {
			await db.insert(settings).values({
				key: "tool_defaults",
				value: updatedDefaults,
				updated_at: new Date().toISOString(),
			});
		}

		// Also save path allowlisting if applicable
		const requestedPaths = approval.requested_paths as string[] | null;
		if (requestedPaths && requestedPaths.length > 0) {
			await addGlobalAllowedPaths(approval.tool, requestedPaths);
		}
	}
}

/**
 * Add paths to the global allowed paths for a tool
 */
export async function addGlobalAllowedPaths(
	toolName: string,
	paths: string[],
): Promise<void> {
	const db = getDb();
	const [existing] = await db
		.select()
		.from(settings)
		.where(eq(settings.key, "permission_config"))
		.limit(1);

	const config: PermissionConfig = (existing?.value as PermissionConfig) || {
		tools: {},
		resources: {},
	};

	if (!config.resources[toolName]) {
		config.resources[toolName] = {};
	}

	const currentPaths = config.resources[toolName].allowedPaths || [];
	const newPaths = [...new Set([...currentPaths, ...paths])];
	config.resources[toolName].allowedPaths = newPaths;

	if (existing) {
		await db
			.update(settings)
			.set({
				value: config,
				updated_at: new Date().toISOString(),
			})
			.where(eq(settings.key, "permission_config"));
	} else {
		await db.insert(settings).values({
			key: "permission_config",
			value: config,
			updated_at: new Date().toISOString(),
		});
	}
}
