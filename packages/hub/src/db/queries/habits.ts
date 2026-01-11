/**
 * Database queries for habits and habit entries
 *
 * Implements CRUD operations using Drizzle ORM.
 * Data changes are automatically replicated via Postgres logical replication (Zero Sync).
 */

import { and, asc, eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { type DbHabit, type DbHabitEntry, habitEntries, habits } from '../drizzle-schema'
import { getDb } from '../instance'

/**
 * Generate a unique habit ID
 */
export function generateHabitId(): string {
  return `habit_${nanoid(12)}`
}

/**
 * Generate a unique habit entry ID
 */
export function generateHabitEntryId(): string {
  return `entry_${nanoid(12)}`
}

/**
 * Generate deterministic habit entry ID from habitId and date
 * This ensures one entry per habit per date
 */
export function generateDeterministicEntryId(habitId: string, date: string): string {
  return `entry_${habitId}_${date}`.replace(/-/g, '')
}

/**
 * Get all enabled habits ordered by sort_order
 */
export async function getEnabledHabits(): Promise<DbHabit[]> {
  const db = getDb()
  return db
    .select()
    .from(habits)
    .where(eq(habits.enabled, true))
    .orderBy(asc(habits.sort_order), asc(habits.name))
}

/**
 * Get a habit by ID
 */
export async function getHabit(id: string): Promise<DbHabit | null> {
  const db = getDb()
  const rows = await db.select().from(habits).where(eq(habits.id, id)).limit(1)
  return rows[0] || null
}

/**
 * Get habit entries for a specific habit and date
 */
export async function getHabitEntry(habitId: string, date: string): Promise<DbHabitEntry | null> {
  const db = getDb()
  const rows = await db
    .select()
    .from(habitEntries)
    .where(and(eq(habitEntries.habit_id, habitId), eq(habitEntries.date, date)))
    .limit(1)
  return rows[0] || null
}

/**
 * Get habit entry by ID
 */
export async function getHabitEntryById(id: string): Promise<DbHabitEntry | null> {
  const db = getDb()
  const rows = await db.select().from(habitEntries).where(eq(habitEntries.id, id)).limit(1)
  return rows[0] || null
}

/**
 * Create a habit entry
 */
export async function createHabitEntry(entry: {
  id: string
  habit_id: string
  date: string
  completed: boolean
  value?: number | null
  notes?: string | null
}): Promise<DbHabitEntry> {
  const db = getDb()
  const [created] = await db
    .insert(habitEntries)
    .values({
      id: entry.id,
      habit_id: entry.habit_id,
      date: entry.date,
      completed: entry.completed,
      value: entry.value ?? null,
      notes: entry.notes ?? null,
    })
    .returning()

  if (!created) {
    throw new Error('Failed to create habit entry')
  }

  return created
}

/**
 * Update a habit entry
 */
export async function updateHabitEntry(
  id: string,
  updates: {
    completed?: boolean
    value?: number | null
    notes?: string | null
  }
): Promise<DbHabitEntry | null> {
  const db = getDb()
  const [updated] = await db
    .update(habitEntries)
    .set(updates)
    .where(eq(habitEntries.id, id))
    .returning()
  return updated || null
}

/**
 * Upsert a habit entry (create or update)
 * Uses deterministic IDs to ensure one entry per habit per date
 */
export async function upsertHabitEntry(entry: {
  habit_id: string
  date: string
  completed: boolean
  value?: number | null
  notes?: string | null
}): Promise<DbHabitEntry> {
  const _db = getDb()
  const id = generateDeterministicEntryId(entry.habit_id, entry.date)

  // Check if entry exists
  const existing = await getHabitEntryById(id)

  if (existing) {
    // Update existing entry
    const updated = await updateHabitEntry(id, {
      completed: entry.completed,
      value: entry.value,
      notes: entry.notes,
    })
    if (!updated) {
      throw new Error(`Failed to update habit entry: ${id}`)
    }
    return updated
  } else {
    // Create new entry
    return createHabitEntry({
      id,
      habit_id: entry.habit_id,
      date: entry.date,
      completed: entry.completed,
      value: entry.value,
      notes: entry.notes,
    })
  }
}
