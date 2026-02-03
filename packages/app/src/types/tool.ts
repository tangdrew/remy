/**
 * Tool types for app
 *
 * Defines tool access levels and configuration types.
 * These match the types from @remy/core to maintain compatibility.
 */

/**
 * Tool access levels for approval configuration
 */
export type ToolAccessLevel = "disabled" | "approval" | "auto";

/**
 * Tool configuration mapping tool names to access levels
 */
export type ToolConfig = Record<string, ToolAccessLevel>;

/**
 * Resource-level permissions for specific tools
 */
export interface ResourcePermissions {
	/** Filesystem: allowed directory paths */
	allowedPaths?: string[];
	/** Shell: allowed command prefixes */
	allowedCommands?: string[];
	/** Generic: allowed resource identifiers (domains, etc.) */
	allowedResources?: string[];
}

/**
 * Combined permission configuration
 */
export interface PermissionConfig {
	/** Tool-level access controls */
	tools: ToolConfig;
	/** Resource-level permissions keyed by tool name */
	resources: Record<string, ResourcePermissions>;
}

/**
 * Scope for remembering approval decisions
 */
export type RememberScope = "once" | "thread" | "global";
