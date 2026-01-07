/**
 * Task Service
 *
 * Higher-level service that wraps task CRUD operations with additional behaviors:
 * - Obsidian bidirectional sync (write-back on completion)
 * - Event publishing (already in queries/tasks.ts)
 *
 * This service should be used instead of direct db/queries/tasks imports when
 * you need the full task workflow including Obsidian sync.
 */

import type { Task, UpdateTaskInput } from '@remy/core/types'
import { getTask, updateTask as updateTaskDb } from '../db/queries/tasks.js'
import {
  ObsidianTasksSyncEngine,
  createSyncEngineConfig,
  type SyncEngineConfig,
} from '../plugins/obsidian-tasks/sync.js'
import type { ObsidianConfig } from '@remy/tools/obsidian/types'
import type { HubDatabase } from '../db/drizzle-client.js'

/**
 * Singleton sync engine instance
 * Lazily initialized when obsidian config is provided
 */
let syncEngine: ObsidianTasksSyncEngine | null = null
let syncEngineDb: HubDatabase | null = null

/**
 * Initialize the task service with Obsidian config
 *
 * Call this during hub startup if Obsidian sync is enabled.
 *
 * @param obsidianConfig - Obsidian configuration (null to disable sync)
 * @param db - Database instance for the sync engine
 */
export function initTaskService(obsidianConfig: ObsidianConfig | null, db: HubDatabase): void {
  if (!obsidianConfig) {
    console.log('[TaskService] Obsidian config not provided, write-back disabled')
    syncEngine = null
    syncEngineDb = null
    return
  }

  const syncConfig = createSyncEngineConfig(obsidianConfig)
  if (!syncConfig) {
    console.log('[TaskService] Obsidian task sync not enabled in config')
    syncEngine = null
    syncEngineDb = null
    return
  }

  syncEngineDb = db
  syncEngine = new ObsidianTasksSyncEngine(syncConfig, db)
  console.log('[TaskService] Initialized with Obsidian sync engine')
}

/**
 * Get the current sync engine (for testing or advanced usage)
 */
export function getSyncEngine(): ObsidianTasksSyncEngine | null {
  return syncEngine
}

/**
 * Update a task with optional Obsidian write-back
 *
 * This is the main entry point for updating tasks. It:
 * 1. Gets the current task state
 * 2. Updates the task in the database
 * 3. Triggers Obsidian write-back if status changed to done/cancelled
 *
 * @param id - Task ID
 * @param input - Update input
 * @returns Updated task or null if not found
 */
export async function updateTaskWithWriteBack(
  id: string,
  input: UpdateTaskInput
): Promise<Task | null> {
  console.log(`[TaskService] updateTaskWithWriteBack called for ${id}`, { status: input.status })

  // Get current task to check for status change
  const currentTask = await getTask(id)
  if (!currentTask) {
    console.log(`[TaskService] Task ${id} not found`)
    return null
  }

  const oldStatus = currentTask.status
  const newStatus = input.status

  console.log(
    `[TaskService] Task ${id}: status ${oldStatus} -> ${newStatus}, source: ${currentTask.source}`
  )

  // Update task in database
  const updatedTask = await updateTaskDb(id, input)
  if (!updatedTask) {
    return null
  }

  // Trigger Obsidian write-back if status changed
  if (syncEngine && newStatus && oldStatus !== newStatus) {
    console.log(`[TaskService] Triggering write-back for ${id}`)
    try {
      const writeBackResult = await syncEngine.triggerWriteBackOnStatusChange(
        id,
        oldStatus,
        newStatus
      )
      console.log(`[TaskService] Write-back result for ${id}: ${writeBackResult}`)
    } catch (error) {
      // Log but don't fail the update - write-back is best-effort
      console.error('[TaskService] Obsidian write-back failed:', error)
    }
  } else {
    console.log(
      `[TaskService] No write-back: syncEngine=${!!syncEngine}, newStatus=${newStatus}, statusChanged=${oldStatus !== newStatus}`
    )
  }

  return updatedTask
}

/**
 * Complete a task (convenience wrapper)
 *
 * Marks a task as done and triggers Obsidian write-back.
 *
 * @param id - Task ID
 * @param notes - Optional completion notes
 * @returns Updated task or null if not found
 */
export async function completeTask(id: string, notes?: string): Promise<Task | null> {
  const currentTask = await getTask(id)
  if (!currentTask) {
    return null
  }

  const input: UpdateTaskInput = {
    status: 'done',
  }

  // Append completion notes if provided
  if (notes) {
    const currentDesc = currentTask.description ?? ''
    input.description = currentDesc
      ? `${currentDesc}\n\n---\nCompletion notes: ${notes}`
      : `Completion notes: ${notes}`
  }

  return updateTaskWithWriteBack(id, input)
}

/**
 * Cancel a task (convenience wrapper)
 *
 * Marks a task as cancelled and triggers Obsidian write-back.
 *
 * @param id - Task ID
 * @param reason - Optional cancellation reason
 * @returns Updated task or null if not found
 */
export async function cancelTask(id: string, reason?: string): Promise<Task | null> {
  const currentTask = await getTask(id)
  if (!currentTask) {
    return null
  }

  const input: UpdateTaskInput = {
    status: 'cancelled',
  }

  // Append cancellation reason if provided
  if (reason) {
    const currentDesc = currentTask.description ?? ''
    input.description = currentDesc
      ? `${currentDesc}\n\n---\nCancellation reason: ${reason}`
      : `Cancellation reason: ${reason}`
  }

  return updateTaskWithWriteBack(id, input)
}
