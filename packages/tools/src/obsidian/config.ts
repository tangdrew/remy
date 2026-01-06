/**
 * Obsidian Plugin Configuration Validation
 *
 * Handles config validation and path security for Obsidian plugin.
 */

import { resolve, relative, isAbsolute } from 'node:path'
import { stat } from 'node:fs/promises'
import type { ObsidianConfig } from './types'

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG = {
  dailyNotePattern: '10 - Daily Notes/YYYY-MM-DD.md',
  timezone: 'America/New_York',
  enableGit: true,
  cacheDir: '.obsidian-agent-cache',
} as const

/**
 * Validates and normalizes Obsidian plugin configuration
 *
 * @param config - Raw configuration object
 * @returns Validated and normalized configuration
 * @throws Error if configuration is invalid
 */
export async function validateConfig(config: unknown): Promise<ObsidianConfig> {
  // Validate config is an object
  if (!config || typeof config !== 'object') {
    throw new Error('ObsidianPlugin requires config object')
  }

  const cfg = config as Record<string, unknown>

  // Validate vaultPath (required)
  if (typeof cfg.vaultPath !== 'string') {
    throw new Error('ObsidianPlugin config.vaultPath must be a string')
  }

  const vaultPath = resolve(cfg.vaultPath)

  // Verify vault path exists and is a directory
  try {
    const stats = await stat(vaultPath)
    if (!stats.isDirectory()) {
      throw new Error(`vaultPath is not a directory: ${vaultPath}`)
    }
  } catch (error) {
    throw new Error(
      `Failed to access vaultPath: ${vaultPath} - ${error instanceof Error ? error.message : String(error)}`
    )
  }

  // Validate dailyNotePattern (optional)
  const dailyNotePattern =
    typeof cfg.dailyNotePattern === 'string'
      ? cfg.dailyNotePattern
      : DEFAULT_CONFIG.dailyNotePattern

  // Validate pattern contains required date tokens
  if (
    !dailyNotePattern.includes('YYYY') ||
    !dailyNotePattern.includes('MM') ||
    !dailyNotePattern.includes('DD')
  ) {
    throw new Error('dailyNotePattern must contain YYYY, MM, and DD tokens')
  }

  // Validate timezone (optional)
  const timezone = typeof cfg.timezone === 'string' ? cfg.timezone : DEFAULT_CONFIG.timezone

  // Basic timezone validation (full IANA validation would require a library)
  if (!isValidTimezone(timezone)) {
    throw new Error(`Invalid timezone: ${timezone}`)
  }

  // Validate enableGit (optional)
  const enableGit = cfg.enableGit === false ? false : DEFAULT_CONFIG.enableGit

  // Validate cacheDir (optional)
  const cacheDir = typeof cfg.cacheDir === 'string' ? cfg.cacheDir : DEFAULT_CONFIG.cacheDir

  // Prevent directory escape in cacheDir
  validatePath(cacheDir, vaultPath)

  return {
    vaultPath,
    dailyNotePattern,
    timezone,
    enableGit,
    cacheDir,
  }
}

/**
 * Validates that a path doesn't escape the vault directory
 *
 * @param targetPath - Path to validate (can be relative or absolute)
 * @param vaultPath - Vault root path
 * @returns Resolved absolute path
 * @throws Error if path escapes vault
 */
export function validatePath(targetPath: string, vaultPath: string): string {
  const resolvedVault = resolve(vaultPath)
  const resolvedTarget = resolve(vaultPath, targetPath)
  const rel = relative(resolvedVault, resolvedTarget)

  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Path escape attempt: ${targetPath}`)
  }

  return resolvedTarget
}

/**
 * Resolves a daily note pattern to a specific date
 *
 * @param pattern - Daily note pattern (e.g., "YYYY-MM-DD.md")
 * @param date - Date to resolve (defaults to today)
 * @param timezone - Timezone for date resolution
 * @returns Resolved path
 */
export function resolvePattern(
  pattern: string,
  date: Date = new Date(),
  timezone: string = DEFAULT_CONFIG.timezone
): string {
  // Use Intl.DateTimeFormat to get date parts in the specified timezone
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  const parts = formatter.formatToParts(date)
  const year = parts.find((p) => p.type === 'year')?.value || ''
  const month = parts.find((p) => p.type === 'month')?.value || ''
  const day = parts.find((p) => p.type === 'day')?.value || ''

  return pattern.replace('YYYY', year).replace('MM', month).replace('DD', day)
}

/**
 * Basic timezone validation
 *
 * Note: This is a simplified check. In production, use a library like luxon
 * to validate against the IANA timezone database.
 *
 * @param timezone - Timezone string to validate
 * @returns True if timezone appears valid
 */
function isValidTimezone(timezone: string): boolean {
  // Very basic check - just ensure it looks like a timezone
  // Real implementation would use Intl.DateTimeFormat or luxon
  try {
    // Try to create a date formatter with this timezone
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}
