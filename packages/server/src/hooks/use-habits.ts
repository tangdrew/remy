/**
 * useHabits hook
 * Queries habits from Zero with real-time reactivity
 */

import { useQuery } from '@rocicorp/zero/react'
import { zero } from '@/components/providers/zero-provider'
import type { Habit, HabitEntry, HabitPeriod } from '@remy/core/types/habit'

export interface HabitRow {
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

export interface HabitEntryRow {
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
  const rows = useQuery<HabitRow>(zero.query.habits.orderBy('sort_order', 'asc'))

  return rows.map(convertHabit)
}

/**
 * Get enabled habits only, sorted by sort_order
 */
export function useEnabledHabits(): Habit[] {
  const rows = useQuery<HabitRow>(
    zero.query.habits.where('enabled', true).orderBy('sort_order', 'asc')
  )

  return rows.map(convertHabit)
}

/**
 * Get a single habit by ID
 */
export function useHabit(habitId: string): Habit | null {
  const [row] = useQuery<HabitRow>(zero.query.habits.where('id', habitId))

  if (!row) return null

  return convertHabit(row)
}

/**
 * Get entries for a specific habit
 */
export function useHabitEntries(habitId: string): HabitEntry[] {
  const rows = useQuery<HabitEntryRow>(
    zero.query.habitEntries.where('habit_id', habitId).orderBy('date', 'desc')
  )

  return rows.map(convertHabitEntry)
}

/**
 * Get entry for a specific habit and date
 */
export function useHabitEntryByDate(habitId: string, date: string): HabitEntry | null {
  const [row] = useQuery<HabitEntryRow>(
    zero.query.habitEntries.where('habit_id', habitId).where('date', date)
  )

  if (!row) return null

  return convertHabitEntry(row)
}
