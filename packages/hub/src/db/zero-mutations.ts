/**
 * Zero Mutations Helper Functions
 *
 * Server-side mutation helpers that use Zero custom mutators.
 * These provide type-safe wrappers around the mutator registry.
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import type { Zero } from '@rocicorp/zero'
import type { Schema } from './zero-schema.generated'
import { mutators, type Mutators } from './zero-mutators'

// Type-safe Zero client that has mutators registered
type ZeroWithMutators = Zero<Schema, Mutators>

/**
 * Generate a unique ID with the given prefix
 * Uses crypto.randomUUID for compatibility
 * @param prefix - The prefix to use (e.g., 'habit', 'entry')
 * @returns A unique ID string like 'habit_abc123...'
 */
export function generateId(prefix: string): string {
  // Use crypto.randomUUID and strip hyphens for compact IDs
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
}

// ============================================================================
// Habit Mutations
// ============================================================================

/**
 * Create a new habit
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param habit - Habit data to create
 * @returns The ID of the created habit
 */
export async function createHabit(
  zero: ZeroWithMutators,
  habit: {
    name: string
    description?: string
    frequency_type: string
    frequency_count?: number
    frequency_period?: string
    tracking_type?: string
    target_value?: number
    unit?: string
    color?: string
    icon?: string
    enabled?: boolean
    sort_order?: string
  }
): Promise<string> {
  const id = generateId('habit')
  const timestamp = Date.now()

  const mutateRequest = mutators.habits.create({
    id,
    ...habit,
    timestamp,
  })

  await zero.mutate(mutateRequest)
  return id
}

/**
 * Update an existing habit
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param id - Habit ID to update
 * @param updates - Partial habit data to update
 */
export async function updateHabit(
  zero: ZeroWithMutators,
  id: string,
  updates: {
    name?: string
    description?: string
    frequency_type?: string
    frequency_count?: number
    frequency_period?: string
    tracking_type?: string
    target_value?: number
    unit?: string
    color?: string
    icon?: string
    enabled?: boolean
    sort_order?: string
  }
): Promise<void> {
  const timestamp = Date.now()

  const mutateRequest = mutators.habits.update({
    id,
    ...updates,
    timestamp,
  })

  await zero.mutate(mutateRequest)
}

/**
 * Delete a habit
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param id - Habit ID to delete
 */
export async function deleteHabit(zero: ZeroWithMutators, id: string): Promise<void> {
  const mutateRequest = mutators.habits.delete({ id })
  await zero.mutate(mutateRequest)
}

// ============================================================================
// Habit Entry Mutations
// ============================================================================

/**
 * Upsert a habit entry (create or update)
 * Supports backfilling entries for past dates
 * Uses deterministic IDs based on habit_id and date to prevent duplicates
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param entry - Entry data to upsert
 * @returns The ID of the entry (deterministic based on habit_id and date)
 */
export async function upsertHabitEntry(
  zero: ZeroWithMutators,
  entry: {
    id?: string
    habit_id: string
    date: string // ISO date string (YYYY-MM-DD)
    completed?: boolean
    value?: number // Float numeric value
    notes?: string
  }
): Promise<string> {
  // Use deterministic ID based on habit_id and date to ensure uniqueness
  // Sanitize date by removing hyphens
  const sanitizedDate = entry.date.replace(/-/g, '')
  const id = entry.id ?? `entry_${entry.habit_id}_${sanitizedDate}`
  const timestamp = Date.now()

  const mutateRequest = mutators.habitEntries.upsert({
    id,
    habit_id: entry.habit_id,
    date: entry.date,
    completed: entry.completed,
    value: entry.value,
    notes: entry.notes,
    timestamp,
  })

  await zero.mutate(mutateRequest)
  return id
}

/**
 * Update an existing habit entry
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param id - Entry ID to update
 * @param updates - Partial entry data to update
 */
export async function updateHabitEntry(
  zero: ZeroWithMutators,
  id: string,
  updates: {
    completed?: boolean
    value?: number // Float numeric value
    notes?: string
  }
): Promise<void> {
  const mutateRequest = mutators.habitEntries.update({
    id,
    ...updates,
  })

  await zero.mutate(mutateRequest)
}

/**
 * Delete a habit entry
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param id - Entry ID to delete
 */
export async function deleteHabitEntry(zero: ZeroWithMutators, id: string): Promise<void> {
  const mutateRequest = mutators.habitEntries.delete({ id })
  await zero.mutate(mutateRequest)
}
