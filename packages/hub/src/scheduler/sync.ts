/**
 * Schedule Sync
 *
 * Syncs schedule files from .remy/schedules/ to the database.
 * Uses upsert semantics based on schedule key (filename).
 *
 * Behavior:
 * - New files: Create schedule in database
 * - Modified files: Update existing schedule
 * - Deleted files: Optionally disable (not delete) orphaned schedules
 *
 * This module is called on hub startup to ensure file-defined schedules
 * are reflected in the database.
 */

import { eq, like } from 'drizzle-orm'
import type { HubDatabase } from '../db/drizzle-client.js'
import { schedules } from '../db/drizzle-schema.js'
import { getNextRunTime } from './cron.js'
import { loadScheduleFiles, getDefaultSchedulesDir, type ScheduleFile } from './loader.js'

/**
 * Sync options
 */
export interface SyncOptions {
  /** Directory containing schedule files */
  schedulesDir?: string

  /** Disable schedules in DB that are not in files */
  disableOrphans?: boolean

  /** Verbose logging */
  verbose?: boolean
}

/**
 * Sync result
 */
export interface SyncResult {
  /** Number of schedules created */
  created: number

  /** Number of schedules updated */
  updated: number

  /** Number of schedules disabled (orphans) */
  disabled: number

  /** Number of schedules unchanged */
  unchanged: number

  /** Errors encountered */
  errors: string[]
}

/**
 * Generate schedule ID from key
 *
 * Uses a deterministic prefix + key format so we can find schedules by key.
 * Format: file:{key}
 */
function generateScheduleId(key: string): string {
  return `file:${key}`
}

/**
 * Sync schedule files to database
 *
 * Called on hub startup to ensure file-defined schedules are in the database.
 */
export async function syncSchedulesToDatabase(
  db: HubDatabase,
  options: SyncOptions = {}
): Promise<SyncResult> {
  const {
    schedulesDir = getDefaultSchedulesDir(),
    disableOrphans = false,
    verbose = false,
  } = options

  const result: SyncResult = {
    created: 0,
    updated: 0,
    disabled: 0,
    unchanged: 0,
    errors: [],
  }

  const log = (message: string) => {
    if (verbose) {
      console.log(`[sync] ${message}`)
    }
  }

  // Load schedule files
  const scheduleFiles = await loadScheduleFiles(schedulesDir)

  if (scheduleFiles.length === 0) {
    log('No schedule files found')
    return result
  }

  log(`Found ${scheduleFiles.length} schedule file(s)`)

  // Track file-defined schedule IDs for orphan detection
  const fileScheduleIds = new Set<string>()

  // Upsert each schedule
  for (const file of scheduleFiles) {
    try {
      const scheduleId = generateScheduleId(file.key)
      fileScheduleIds.add(scheduleId)

      // Check if schedule exists
      const [existing] = await db
        .select()
        .from(schedules)
        .where(eq(schedules.id, scheduleId))
        .limit(1)

      const now = new Date()
      const nowIso = now.toISOString()

      // Calculate next run time for recurring schedules
      let nextRunAt: string | null = null
      if (file.type === 'recurring' && file.cron && file.enabled) {
        const nextRun = getNextRunTime(file.cron, now, file.timezone)
        nextRunAt = nextRun?.toISOString() ?? null
      } else if (file.type === 'once' && file.runAt && file.enabled) {
        nextRunAt = file.runAt.toISOString()
      }

      const scheduleData = {
        id: scheduleId,
        name: file.name,
        type: file.type,
        execution: file.execution,
        function: file.function ?? null,
        function_config: file.config ?? null,
        cron: file.cron || '',
        run_at: file.runAt?.toISOString() ?? null,
        enabled: file.enabled,
        prompt: file.prompt,
        thread_title_template: file.threadTitleTemplate ?? null,
        allowed_tools: file.allowedTools,
        timezone: file.timezone,
        next_run_at: nextRunAt,
        retry_enabled: file.retry.enabled,
        max_retries: file.retry.maxAttempts,
        retry_delay_ms: file.retry.delayMs,
        retry_backoff_multiplier: file.retry.backoffMultiplier,
      }

      if (existing) {
        // Check if anything changed (comparing jsonb fields as serialized)
        const existingAllowedTools = JSON.stringify(existing.allowed_tools)
        const newAllowedTools = JSON.stringify(scheduleData.allowed_tools)
        const existingFunctionConfig = JSON.stringify(existing.function_config)
        const newFunctionConfig = JSON.stringify(scheduleData.function_config)

        const hasChanges =
          existing.name !== scheduleData.name ||
          existing.type !== scheduleData.type ||
          existing.execution !== scheduleData.execution ||
          existing.function !== scheduleData.function ||
          existingFunctionConfig !== newFunctionConfig ||
          existing.cron !== scheduleData.cron ||
          existing.run_at !== scheduleData.run_at ||
          existing.enabled !== scheduleData.enabled ||
          existing.prompt !== scheduleData.prompt ||
          existing.thread_title_template !== scheduleData.thread_title_template ||
          existingAllowedTools !== newAllowedTools ||
          existing.timezone !== scheduleData.timezone ||
          existing.retry_enabled !== scheduleData.retry_enabled ||
          existing.max_retries !== scheduleData.max_retries ||
          existing.retry_delay_ms !== scheduleData.retry_delay_ms ||
          existing.retry_backoff_multiplier !== scheduleData.retry_backoff_multiplier

        if (hasChanges) {
          // Update existing schedule
          await db
            .update(schedules)
            .set({
              ...scheduleData,
              // Preserve last_run_at from existing schedule
              last_run_at: existing.last_run_at,
            })
            .where(eq(schedules.id, scheduleId))

          log(`Updated schedule: ${file.name} (${file.key})`)
          result.updated++
        } else {
          log(`Unchanged schedule: ${file.name} (${file.key})`)
          result.unchanged++
        }
      } else {
        // Create new schedule
        await db.insert(schedules).values({
          ...scheduleData,
          created_at: nowIso,
        })

        log(`Created schedule: ${file.name} (${file.key})`)
        result.created++
      }
    } catch (error) {
      const message = `Failed to sync schedule ${file.key}: ${error}`
      console.error(`[sync] ${message}`)
      result.errors.push(message)
    }
  }

  // Handle orphans (schedules in DB but not in files)
  if (disableOrphans) {
    // Find file-sourced schedules that are no longer in files
    const allFileSchedules = await db.select().from(schedules).where(like(schedules.id, 'file:%'))

    for (const schedule of allFileSchedules) {
      if (!fileScheduleIds.has(schedule.id) && schedule.enabled) {
        // Disable orphaned schedule
        await db.update(schedules).set({ enabled: false }).where(eq(schedules.id, schedule.id))

        log(`Disabled orphan schedule: ${schedule.name} (${schedule.id})`)
        result.disabled++
      }
    }
  }

  // Summary log
  if (verbose) {
    console.log(
      `[sync] Complete: ${result.created} created, ${result.updated} updated, ` +
        `${result.unchanged} unchanged, ${result.disabled} disabled, ${result.errors.length} errors`
    )
  }

  return result
}
