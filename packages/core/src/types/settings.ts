/**
 * Settings entity - global application settings
 */

import type { PermissionConfig, ToolConfig } from './tool'

export interface Setting {
  key: string
  value: unknown
  updatedAt: Date
}

export interface CreateSettingInput {
  key: string
  value: unknown
}

export interface UpdateSettingInput {
  value: unknown
}

/**
 * Well-known settings keys
 */
export const SETTING_KEYS = {
  TOOL_DEFAULTS: 'tool_defaults',
  PERMISSION_CONFIG: 'permission_config',
} as const

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS]

/**
 * Typed settings values
 */
export interface SettingValues {
  [SETTING_KEYS.TOOL_DEFAULTS]: ToolConfig
  [SETTING_KEYS.PERMISSION_CONFIG]: PermissionConfig
}
