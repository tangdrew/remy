/**
 * Zero Mutations for Remy Web Client
 *
 * Client-side mutations using Zero custom mutators.
 * These provide optimistic updates that sync to the server.
 *
 * Uses the mutator registry pattern:
 * - mutators.messages.send({...}) returns a MutateRequest
 * - zero.mutate(request) executes the mutation
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import type { Zero } from "@rocicorp/zero"
import type { Schema } from "../../../hub/src/db/zero-schema.generated"
import { mutators, type Mutators } from "../../../hub/src/db/zero-mutators"

// Type-safe Zero client that has mutators registered
type ZeroWithMutators = Zero<Schema, Mutators>

/**
 * Generate a unique ID with the given prefix
 * Uses crypto.randomUUID for browser compatibility
 * @param prefix - The prefix to use (e.g., 'msg', 'part')
 * @returns A unique ID string like 'msg_abc123...'
 */
export function generateId(prefix: string): string {
  // Use crypto.randomUUID and strip hyphens for compact IDs
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
}

/**
 * Send a message and create assistant placeholder
 *
 * Uses Zero custom mutator to:
 * 1. Create user message with status 'completed'
 * 2. Create user text part with content
 * 3. Create assistant message placeholder with status 'streaming'
 *
 * After calling this, the client should:
 * 1. POST /threads/:id/run with assistantMessageId
 * 2. The useMessageStream hook will connect to SSE automatically
 *
 * @param zero - Zero client instance (must have mutators registered)
 * @param threadId - Thread ID to add messages to
 * @param content - User message content
 * @returns Object with userMessageId and assistantMessageId
 */
export async function sendMessage(
  zero: ZeroWithMutators,
  threadId: string,
  content: string
): Promise<{ userMessageId: string; assistantMessageId: string }> {
  // Generate IDs upfront so we can return them
  const userMessageId = generateId('msg')
  const assistantMessageId = generateId('msg')
  const userPartId = generateId('part')
  const timestamp = Date.now()

  // Create the mutation request from the mutator registry
  const mutateRequest = mutators.messages.send({
    threadId,
    content,
    userMessageId,
    assistantMessageId,
    userPartId,
    timestamp,
  })

  // Execute the mutation (type-safe: requires Zero<Schema, Mutators>)
  await zero.mutate(mutateRequest)

  return { userMessageId, assistantMessageId }
}

/**
 * Create a habit entry ID deterministically from habitId and date
 * This ensures we can upsert entries (one entry per habit per date)
 *
 * @param habitId - Habit ID
 * @param date - ISO date string (YYYY-MM-DD)
 * @returns Deterministic entry ID
 */
export function generateHabitEntryId(habitId: string, date: string): string {
  // Use a deterministic format: entry_{habitId}_{date}
  // This ensures the same ID for the same habit+date combination
  return `entry_${habitId}_${date}`.replace(/-/g, '')
}

/**
 * Upsert a habit entry (create or update)
 *
 * Supports backfilling entries for past dates.
 * Uses deterministic IDs to ensure one entry per habit per date.
 *
 * @param zero - Zero client instance
 * @param habitId - Habit ID
 * @param date - ISO date string (YYYY-MM-DD)
 * @param completed - Completion status (for boolean habits)
 * @param value - Numeric value (for numeric habits)
 * @param notes - Optional notes
 * @returns Entry ID
 */
export async function upsertHabitEntry(
  zero: ZeroWithMutators,
  habitId: string,
  date: string,
  completed: boolean,
  value?: number,
  notes?: string
): Promise<string> {
  // Generate deterministic ID
  const id = generateHabitEntryId(habitId, date)
  const timestamp = Date.now()

  // Create the mutation request
  const mutateRequest = mutators.habitEntries.upsert({
    id,
    habit_id: habitId,
    date,
    completed,
    value,
    notes,
    timestamp,
  })

  // Execute the mutation
  await zero.mutate(mutateRequest)

  return id
}

/**
 * Create a new habit
 *
 * @param zero - Zero client instance
 * @param input - Habit creation data
 * @returns Habit ID
 */
export async function createHabit(
  zero: ZeroWithMutators,
  input: {
    id?: string
    name: string
    description?: string
    frequency: { type: 'daily' } | { type: 'times_per_period'; count: number; period: string }
    trackingType?: 'boolean' | 'numeric'
    targetValue?: number
    unit?: string
    color?: string
    icon?: string
    enabled?: boolean
    sortOrder?: string
  }
): Promise<string> {
  const id = input.id ?? generateId('habit')
  const timestamp = Date.now()

  // Convert frequency to database columns
  const frequencyType = input.frequency.type
  const frequencyCount = input.frequency.type === 'times_per_period' ? input.frequency.count : undefined
  const frequencyPeriod = input.frequency.type === 'times_per_period' ? input.frequency.period : undefined

  const mutateRequest = mutators.habits.create({
    id,
    name: input.name,
    description: input.description,
    frequency_type: frequencyType,
    frequency_count: frequencyCount,
    frequency_period: frequencyPeriod,
    tracking_type: input.trackingType,
    target_value: input.targetValue,
    unit: input.unit,
    color: input.color,
    icon: input.icon,
    enabled: input.enabled,
    sort_order: input.sortOrder,
    timestamp,
  })

  await zero.mutate(mutateRequest)

  return id
}

/**
 * Update an existing habit
 *
 * @param zero - Zero client instance
 * @param id - Habit ID
 * @param updates - Partial habit data to update
 */
export async function updateHabit(
  zero: ZeroWithMutators,
  id: string,
  updates: {
    name?: string
    description?: string
    frequency?: { type: 'daily' } | { type: 'times_per_period'; count: number; period: string }
    trackingType?: 'boolean' | 'numeric'
    targetValue?: number
    unit?: string
    color?: string
    icon?: string
    enabled?: boolean
    sortOrder?: string
  }
): Promise<void> {
  const timestamp = Date.now()

  // Convert frequency if provided
  const frequencyType = updates.frequency?.type
  const frequencyCount = updates.frequency?.type === 'times_per_period' ? updates.frequency.count : undefined
  const frequencyPeriod = updates.frequency?.type === 'times_per_period' ? updates.frequency.period : undefined

  const mutateRequest = mutators.habits.update({
    id,
    name: updates.name,
    description: updates.description,
    frequency_type: frequencyType,
    frequency_count: frequencyCount,
    frequency_period: frequencyPeriod,
    tracking_type: updates.trackingType,
    target_value: updates.targetValue,
    unit: updates.unit,
    color: updates.color,
    icon: updates.icon,
    enabled: updates.enabled,
    sort_order: updates.sortOrder,
    timestamp,
  })

  await zero.mutate(mutateRequest)
}

/**
 * Delete a habit
 *
 * @param zero - Zero client instance
 * @param id - Habit ID
 */
export async function deleteHabit(zero: ZeroWithMutators, id: string): Promise<void> {
  const mutateRequest = mutators.habits.delete({ id })
  await zero.mutate(mutateRequest)
}

/**
 * Update a habit entry
 *
 * @param zero - Zero client instance
 * @param id - Entry ID
 * @param updates - Partial entry data to update
 */
export async function updateHabitEntry(
  zero: ZeroWithMutators,
  id: string,
  updates: {
    completed?: boolean
    value?: number
    notes?: string
  }
): Promise<void> {
  const mutateRequest = mutators.habitEntries.update({
    id,
    completed: updates.completed,
    value: updates.value,
    notes: updates.notes,
  })

  await zero.mutate(mutateRequest)
}

/**
 * Delete a habit entry
 *
 * @param zero - Zero client instance
 * @param id - Entry ID
 */
export async function deleteHabitEntry(zero: ZeroWithMutators, id: string): Promise<void> {
  const mutateRequest = mutators.habitEntries.delete({ id })
  await zero.mutate(mutateRequest)
}
