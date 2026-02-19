/**
 * Settings types for app
 *
 * Settings are stored as key-value pairs with typed values.
 * This file defines the TypeScript types using camelCase for app layer.
 */

import type { PushSubscriptionData } from "@/services/push-notifications";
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
 * LLM provider configuration
 */
export interface LLMConfig {
	provider: string;
	model: string;
}

/**
 * Auth status information for the configured provider
 */
export interface AuthStatusInfo {
	provider: string;
	type: "oauth" | "api_key" | "env" | "none";
	expires?: number;
}

/**
 * Well-known setting keys
 */
export const SETTING_KEYS = {
	TOOL_DEFAULTS: "tool_defaults",
	PERMISSION_CONFIG: "permission_config",
	LLM_CONFIG: "llm_config",
	AUTH_STATUS: "auth_status",
	PUSH_SUBSCRIPTIONS: "push_subscriptions",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/**
 * Typed setting values by key
 */
export interface SettingValues {
	[SETTING_KEYS.TOOL_DEFAULTS]: ToolConfig;
	[SETTING_KEYS.PERMISSION_CONFIG]: PermissionConfig;
	[SETTING_KEYS.LLM_CONFIG]: LLMConfig;
	[SETTING_KEYS.AUTH_STATUS]: AuthStatusInfo;
	[SETTING_KEYS.PUSH_SUBSCRIPTIONS]: PushSubscriptionData[];
}
