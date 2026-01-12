/**
 * Habits Index Route - List all habits
 * Shows habit tracking interface with today's tracking
 */

import { createFileRoute } from '@tanstack/react-router'
import { HabitList } from '@/components/habits/HabitList'
import { useEnabledHabits } from '@/hooks/use-habits'

export const Route = createFileRoute('/habits/')({
  component: HabitsPage,
})

function HabitsPage() {
  const habits = useEnabledHabits()

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-8">
        {/* Header */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Habits</h1>
          <p className="text-sm text-muted-foreground">Track your daily habits and routines</p>
        </div>

        {/* Habit List */}
        <HabitList habits={habits} />
      </div>
    </div>
  )
}
