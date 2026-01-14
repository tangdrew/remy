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
