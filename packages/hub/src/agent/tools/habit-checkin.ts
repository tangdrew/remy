/**
 * Hub-Native Habit Check-in Tools
 *
 * These tools run directly in the hub with database access via Drizzle queries.
 * They provide habit status and check-in functionality for the agent.
 *
 * Uses Drizzle ORM for database access (same pattern as task-tools).
 * Data changes are automatically synced via Zero Sync.
 */

import type { Tool } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'

import {
  getEnabledHabits,
  getHabit,
  getHabitEntry,
  upsertHabitEntry,
} from '../../db/queries/habits.js'

/**
 * Format date as YYYY-MM-DD
 */
function formatDate(date: Date): string {
  const parts = date.toISOString().split('T')
  return parts[0] ?? date.toISOString().substring(0, 10)
}

/**
 * Create hub-native habit check-in tools
 *
 * These tools have direct database access and don't need worker routing.
 * They are merged with other hub-native tools in createWorkerTools().
 */
export function createHabitCheckinTools(): Record<string, Tool> {
  return {
    habit_status: tool({
      description:
        'Get current habit status for today. Returns all enabled habits with their completion status for today. Use this to see what habits need to be done.',
      inputSchema: z.object({
        date: z
          .string()
          .optional()
          .describe('Optional date in ISO-8601 format (YYYY-MM-DD). Defaults to today.'),
      }),
      execute: async (args) => {
        try {
          const targetDate = args.date || formatDate(new Date())

          // Query all enabled habits
          const habitsList = await getEnabledHabits()

          // Query habit entries for the target date
          const statusPromises = habitsList.map(async (habit) => {
            const entry = await getHabitEntry(habit.id, targetDate)

            return {
              id: habit.id,
              name: habit.name,
              description: habit.description,
              trackingType: habit.tracking_type,
              targetValue: habit.target_value,
              unit: habit.unit,
              icon: habit.icon,
              color: habit.color,
              completed: entry?.completed ?? false,
              value: entry?.value ?? null,
              notes: entry?.notes ?? null,
              entryId: entry?.id ?? null,
            }
          })

          const statuses = await Promise.all(statusPromises)

          return {
            date: targetDate,
            habits: statuses,
            total: statuses.length,
            completed: statuses.filter((h) => h.completed).length,
            pending: statuses.filter((h) => !h.completed).length,
          }
        } catch (error) {
          console.error('[habit_status] Error:', error)
          return {
            error: error instanceof Error ? error.message : 'Failed to get habit status',
          }
        }
      },
    }),

    habit_checkin: tool({
      description:
        'Check in a habit for today or a specific date. Creates or updates a habit entry. Use this to mark a habit as complete or log a numeric value.',
      inputSchema: z.object({
        habit_id: z.string().describe('Habit ID (required).'),
        date: z
          .string()
          .optional()
          .describe('Date in ISO-8601 format (YYYY-MM-DD). Defaults to today.'),
        completed: z
          .boolean()
          .optional()
          .describe('For boolean habits: mark as complete (default: true).'),
        value: z
          .number()
          .optional()
          .describe('For numeric habits: the value to log (e.g., 8500 steps).'),
        notes: z.string().optional().describe('Optional notes or reflection.'),
      }),
      execute: async (args) => {
        try {
          const targetDate = args.date || formatDate(new Date())

          // Validate the habit exists
          const habit = await getHabit(args.habit_id)

          if (!habit) {
            return {
              success: false,
              error: `Habit not found: ${args.habit_id}`,
            }
          }

          // Default completed to true for boolean habits if not specified
          const completed =
            args.completed ?? (habit.tracking_type === 'boolean' ? true : !!args.value)

          // Upsert the habit entry
          const entry = await upsertHabitEntry({
            habit_id: args.habit_id,
            date: targetDate,
            completed,
            value: args.value,
            notes: args.notes,
          })

          return {
            success: true,
            entry: {
              id: entry.id,
              habitId: args.habit_id,
              habitName: habit.name,
              date: targetDate,
              completed,
              value: args.value,
              notes: args.notes,
            },
            message: `Checked in habit: ${habit.name} for ${targetDate}`,
          }
        } catch (error) {
          console.error('[habit_checkin] Error:', error)
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to check in habit',
          }
        }
      },
    }),
  }
}
