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
  value: unknown // jsonb column returns unknown in Postgres
  updated_at: string
}

/**
 * Convert database row to Setting type
 */
function rowToSetting(row: SettingRow): Setting {
  return {
    key: row.key,
    value: row.value, // jsonb is already parsed by Postgres driver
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
export async function getSetting(key: string): Promise<Setting | null> {
  const db = getDb()
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1)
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

  const settingData = {
    key,
    value, // jsonb columns accept objects directly in Postgres
    updated_at: now,
  }

  // Check if setting exists and upsert
  const [current] = await db.select().from(settings).where(eq(settings.key, key)).limit(1)

  if (current) {
    // Update existing setting
    await db.update(settings).set(settingData).where(eq(settings.key, key))
  } else {
    // Insert new setting
    await db.insert(settings).values(settingData)
  }

  return rowToSetting(settingData)
}

/**
 * Get tool defaults configuration
 *
 * Returns the global default tool access levels, or null if not configured.
 */
export async function getToolDefaults(): Promise<ToolConfig | null> {
  const setting = await getSetting(SETTING_KEYS.TOOL_DEFAULTS)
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
