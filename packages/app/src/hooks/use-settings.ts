/**
 * Settings hook - Manage application settings via Zero Sync
 *
 * Provides typed access to settings with automatic camelCase conversion.
 * Settings are stored as key-value pairs and synced via Zero.
 */

import { useCallback, useMemo } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type { AuthStatusInfo, LLMConfig, Setting } from "../types/settings";
import { SETTING_KEYS } from "../types/settings";
import type { PermissionConfig, ToolConfig } from "../types/tool";

interface UseSettingsReturn {
	/**
	 * Get a setting by key with type safety
	 */
	getSetting: <K extends keyof typeof SETTING_KEYS>(
		key: (typeof SETTING_KEYS)[K],
	) => unknown | null;

	/**
	 * Get tool defaults configuration
	 */
	toolDefaults: ToolConfig | null;

	/**
	 * Get permission configuration (resource-level permissions)
	 */
	permissionConfig: PermissionConfig | null;

	/**
	 * Get LLM provider/model configuration
	 */
	llmConfig: LLMConfig | null;

	/**
	 * Get auth status for the configured provider
	 */
	authStatus: AuthStatusInfo | null;

	/**
	 * Update a setting
	 */
	updateSetting: (key: string, value: unknown) => void;

	/**
	 * Update tool defaults configuration
	 */
	updateToolDefaults: (config: ToolConfig) => void;

	/**
	 * Update permission configuration
	 */
	updatePermissionConfig: (config: PermissionConfig) => void;

	/**
	 * Update LLM provider/model configuration
	 */
	updateLLMConfig: (config: LLMConfig) => void;

	/**
	 * Delete a setting
	 */
	deleteSetting: (key: string) => void;

	/**
	 * All settings as camelCase objects
	 */
	settings: Setting[];
}

/**
 * Convert Zero settings row (snake_case) to app Setting type (camelCase)
 */
function convertSetting(row: any): Setting {
	return {
		key: row.key,
		value: row.value,
		updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
	};
}

export function useSettings(): UseSettingsReturn {
	const zero = useZero();
	const [settingRows] = useQuery(queries.settings.all());

	// Convert Zero rows to app Setting types
	const settings = useMemo(() => {
		return settingRows.map(convertSetting);
	}, [settingRows]);

	// Build a map for quick lookup
	const settingsMap = useMemo(() => {
		const map = new Map<string, unknown>();
		for (const setting of settings) {
			map.set(setting.key, setting.value);
		}
		return map;
	}, [settings]);

	const getSetting = useCallback(
		<K extends keyof typeof SETTING_KEYS>(
			key: (typeof SETTING_KEYS)[K],
		): unknown | null => {
			return settingsMap.get(key) ?? null;
		},
		[settingsMap],
	);

	// Tool defaults configuration
	const toolDefaults = useMemo(() => {
		const value = settingsMap.get(SETTING_KEYS.TOOL_DEFAULTS);
		return value ? (value as ToolConfig) : null;
	}, [settingsMap]);

	// Permission configuration
	const permissionConfig = useMemo(() => {
		const value = settingsMap.get(SETTING_KEYS.PERMISSION_CONFIG);
		return value ? (value as PermissionConfig) : null;
	}, [settingsMap]);

	// LLM provider/model configuration
	const llmConfig = useMemo(() => {
		const value = settingsMap.get(SETTING_KEYS.LLM_CONFIG);
		return value ? (value as LLMConfig) : null;
	}, [settingsMap]);

	// Auth status for configured provider
	const authStatus = useMemo(() => {
		const value = settingsMap.get(SETTING_KEYS.AUTH_STATUS);
		return value ? (value as AuthStatusInfo) : null;
	}, [settingsMap]);

	const updateSetting = useCallback(
		(key: string, value: unknown) => {
			const timestamp = Date.now();

			zero.mutate(
				mutators.settings.upsert({
					key,
					value,
					timestamp,
				}),
			);
		},
		[zero],
	);

	const updateToolDefaults = useCallback(
		(config: ToolConfig) => {
			updateSetting(SETTING_KEYS.TOOL_DEFAULTS, config);
		},
		[updateSetting],
	);

	const updatePermissionConfig = useCallback(
		(config: PermissionConfig) => {
			updateSetting(SETTING_KEYS.PERMISSION_CONFIG, config);
		},
		[updateSetting],
	);

	const updateLLMConfig = useCallback(
		(config: LLMConfig) => {
			updateSetting(SETTING_KEYS.LLM_CONFIG, config);
		},
		[updateSetting],
	);

	const deleteSetting = useCallback(
		(key: string) => {
			zero.mutate(
				mutators.settings.delete({
					key,
				}),
			);
		},
		[zero],
	);

	return {
		getSetting,
		toolDefaults,
		permissionConfig,
		llmConfig,
		authStatus,
		updateSetting,
		updateToolDefaults,
		updatePermissionConfig,
		updateLLMConfig,
		deleteSetting,
		settings,
	};
}
