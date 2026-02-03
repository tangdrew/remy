/**
 * Settings types for app
 *
 * Settings are stored as key-value pairs with typed values.
 * This file defines the TypeScript types using camelCase for app layer.
 */

import type { PermissionConfig, ToolConfig } from "./tool";

/**
 * Setting entity (camelCase for app layer)
 */
export interface Setting {
	key: string;
	value: unknown;
	updatedAt: Date;
}

/**
 * Well-known setting keys
 */
export const SETTING_KEYS = {
	TOOL_DEFAULTS: "tool_defaults",
	PERMISSION_CONFIG: "permission_config",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/**
 * Typed setting values by key
 */
export interface SettingValues {
	[SETTING_KEYS.TOOL_DEFAULTS]: ToolConfig;
	[SETTING_KEYS.PERMISSION_CONFIG]: PermissionConfig;
}
