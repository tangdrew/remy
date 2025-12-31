/**
 * Database queries for settings
 *
 * Settings store global application configuration as key-value pairs with JSON values.
 * Settings are hub-local and do not use the outbox pattern (not synchronized to clients).
 */

import type { Setting, ToolConfig } from '@remy/core'
import { SETTING_KEYS } from '@remy/core'
import { eq } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { settings } from '../drizzle-schema'

/**
 * Database row type for settings (snake_case)
 * Drizzle stores dates as ISO strings in SQLite text columns
 */
interface SettingRow {
  key: string
  value: string // JSON string
  updated_at: string
}

/**
 * Convert database row to Setting type
 */
function rowToSetting(row: SettingRow): Setting {
  return {
    key: row.key,
    value: JSON.parse(row.value),
    updatedAt: new Date(row.updated_at),
  }
}

/**
 * NOTE: These functions use a global db instance (set by setSettingsDatabase).
 * TODO: Update all callers to pass db instance explicitly.
 */

let _globalDb: HubDatabase | null = null

/**
 * Set the database instance.
 */
export function setSettingsDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Settings database not initialized. Call setSettingsDatabase() first.')
  }
  return _globalDb
}

/**
 * Get a setting by key
 */
export function getSetting(key: string): Setting | null {
  const db = getDb()
  const row = db.select().from(settings).where(eq(settings.key, key)).get()
  return row ? rowToSetting(row) : null
}

/**
 * Set a setting (creates or updates)
 *
 * Settings are hub-local configuration and do not publish state change events.
 */
export async function setSetting(key: string, value: unknown): Promise<Setting> {
  const db = getDb()
  const now = new Date().toISOString()
  const valueJson = JSON.stringify(value)

  const settingData = {
    key,
    value: valueJson,
    updated_at: now,
  }

  // Check if setting exists and upsert
  const current = db.select().from(settings).where(eq(settings.key, key)).get()

  if (current) {
    // Update existing setting
    db.update(settings).set(settingData).where(eq(settings.key, key)).run()
  } else {
    // Insert new setting
    db.insert(settings).values(settingData).run()
  }

  return rowToSetting(settingData)
}

/**
 * Get tool defaults configuration
 *
 * Returns the global default tool access levels, or null if not configured.
 */
export function getToolDefaults(): ToolConfig | null {
  const setting = getSetting(SETTING_KEYS.TOOL_DEFAULTS)
  return setting ? (setting.value as ToolConfig) : null
}

/**
 * Set tool defaults configuration
 *
 * Updates the global default tool access levels.
 */
export async function setToolDefaults(config: ToolConfig): Promise<Setting> {
  return setSetting(SETTING_KEYS.TOOL_DEFAULTS, config)
}
