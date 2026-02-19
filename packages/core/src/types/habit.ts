/**
 * Habit tracking types
 */

export type HabitPeriod = 'day' | 'week' | 'month' | 'quarter'

export type HabitFrequency =
  | { type: 'daily' }
  | { type: 'times_per_period'; count: number; period: HabitPeriod }

export type HabitTrackingType = 'boolean' | 'numeric'

export type HabitEntryStatus = 'done' | 'skip' | null

/**
 * Habit entity - represents a recurring habit to track
 */
export interface Habit {
  id: string // habit_xxxxx (nanoid)
  name: string // "Workout", "Meditate"
  description: string | null // Optional context
  frequency: HabitFrequency // How often
  trackingType: HabitTrackingType // boolean or numeric
  targetValue: number | null // For numeric: goal value (e.g., 10000 steps)
  unit: string | null // For numeric: "steps", "glasses", "minutes"
  color: string | null // For visualization
  icon: string | null // Emoji or icon name
  enabled: boolean // Active or archived
  sortOrder: string // Fractional indexing for manual ordering
  createdAt: Date
  updatedAt: Date
}

/**
 * Habit entry - daily/periodic completion record
 */
export interface HabitEntry {
  id: string // entry_xxxxx
  habitId: string // FK to habit
  date: string // "2026-01-08" (YYYY-MM-DD, calendar date) - user-selectable for backfill
  completed: boolean // For boolean habits: did they do it?
  value: number | null // For numeric habits: actual value as float (e.g., 12847.5 steps)
  notes: string | null // Optional reflection
  status: HabitEntryStatus // 'done' | 'skip' | null
  createdAt: Date
}

/**
 * Input for creating a new habit
 */
export interface CreateHabitInput {
  id?: string
  name: string
  description?: string
  frequency: HabitFrequency
  trackingType?: HabitTrackingType
  targetValue?: number
  unit?: string
  color?: string
  icon?: string
  enabled?: boolean
  sortOrder?: string
}

/**
 * Input for updating an existing habit
 */
export interface UpdateHabitInput {
  name?: string
  description?: string | null
  frequency?: HabitFrequency
  trackingType?: HabitTrackingType
  targetValue?: number | null
  unit?: string | null
  color?: string | null
  icon?: string | null
  enabled?: boolean
  sortOrder?: string
}

/**
 * Input for creating a habit entry
 */
export interface CreateHabitEntryInput {
  id?: string
  habitId: string
  date: string // YYYY-MM-DD - user can select any date for backfill
  completed: boolean
  value?: number // Float value for numeric tracking
  notes?: string
  status?: HabitEntryStatus
}

/**
 * Input for updating a habit entry
 */
export interface UpdateHabitEntryInput {
  completed?: boolean
  value?: number | null // Float value for numeric tracking
  notes?: string | null
  status?: HabitEntryStatus
}
