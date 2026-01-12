/**
 * useHabits hook
 * Queries habits from Zero with real-time reactivity
 */

import { useQuery } from '@rocicorp/zero/react'
import { queries } from '@remy/hub/db/zero-queries'
import type { Habit, HabitEntry, HabitPeriod } from '@remy/core/types/habit'

interface HabitRow {
  id: string
  name: string
  description: string | null
  frequency_type: string
  frequency_count: number | null
  frequency_period: string | null
  tracking_type: string
  target_value: number | null
  unit: string | null
  color: string | null
  icon: string | null
  enabled: boolean
  sort_order: string
  created_at: number | null
  updated_at: number | null
}

interface HabitEntryRow {
  id: string
  habit_id: string
  date: string
  completed: boolean
  value: number | null
  notes: string | null
  created_at: number | null
}

/**
 * Convert habit row to Habit type
 */
function convertHabit(row: HabitRow): Habit {
  const frequency =
    row.frequency_type === 'daily'
      ? ({ type: 'daily' } as const)
      : ({
          type: 'times_per_period' as const,
          count: row.frequency_count ?? 1,
          period: (row.frequency_period ?? 'week') as HabitPeriod,
        } as const)

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    frequency,
    trackingType: (row.tracking_type as 'boolean' | 'numeric') ?? 'boolean',
    targetValue: row.target_value,
    unit: row.unit,
    color: row.color,
    icon: row.icon,
    enabled: row.enabled ?? true,
    sortOrder: row.sort_order ?? '',
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
  }
}

/**
 * Convert habit entry row to HabitEntry type
 */
function convertHabitEntry(row: HabitEntryRow): HabitEntry {
  return {
    id: row.id,
    habitId: row.habit_id,
    date: row.date,
    completed: row.completed ?? false,
    value: row.value,
    notes: row.notes,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
  }
}

/**
 * Get all habits, sorted by sort_order
 */
export function useHabits(): Habit[] {
  const [rows] = useQuery(queries.habits.all())

  return (rows ?? []).map((row) => convertHabit(row as HabitRow))
}

/**
 * Get enabled habits only, sorted by sort_order
 */
export function useEnabledHabits(): Habit[] {
  const [rows] = useQuery(queries.habits.enabled())

  return (rows ?? []).map((row) => convertHabit(row as HabitRow))
}

/**
 * Get a single habit by ID
 */
export function useHabit(habitId: string): Habit | null {
  const [rows] = useQuery(queries.habits.byId({ id: habitId }))
  const row = rows?.[0]

  if (!row) return null

  return convertHabit(row as HabitRow)
}

/**
 * Get entries for a specific habit
 */
export function useHabitEntries(habitId: string): HabitEntry[] {
  const [rows] = useQuery(queries.habitEntries.byHabit({ habitId }))

  return (rows ?? []).map((row) => convertHabitEntry(row as HabitEntryRow))
}

/**
 * Get entry for a specific habit and date
 */
export function useHabitEntryByDate(habitId: string, date: string): HabitEntry | null {
  const [rows] = useQuery(queries.habitEntries.byHabitAndDate({ habitId, date }))
  const row = rows?.[0]

  if (!row) return null

  return convertHabitEntry(row as HabitEntryRow)
}
