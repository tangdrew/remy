/**
 * HabitCalendar Component
 * Calendar view showing habit completion status with date picker for backfill
 */

import type { Habit } from '@remy/core/types/habit'
import { mutators } from '@remy/hub/db/zero-mutators'
import { CheckCircle2, Circle, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, useMemo } from 'react'
import { zero } from '@/components/providers/zero-provider'
import { Button } from '@/components/ui/button'
import { useHabitEntries } from '@/hooks/use-habits'

interface HabitCalendarProps {
  habit: Habit
}

export function HabitCalendar({ habit }: HabitCalendarProps) {
  const entries = useHabitEntries(habit.id)
  const [currentDate, setCurrentDate] = useState(new Date())
  const [isUpdating, setIsUpdating] = useState<string | null>(null)

  // Create a map of date -> entry for quick lookup
  const entriesMap = useMemo(() => {
    const map = new Map()
    for (const entry of entries) {
      map.set(entry.date, entry)
    }
    return map
  }, [entries])

  // Calculate calendar grid (showing current month)
  const calendar = useMemo(() => {
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    // Get first day of month and how many days in month
    const firstDay = new Date(year, month, 1)
    const lastDay = new Date(year, month + 1, 0)
    const daysInMonth = lastDay.getDate()
    const startDayOfWeek = firstDay.getDay() // 0 = Sunday

    // Build array of days (null for empty cells)
    const days: (Date | null)[] = []

    // Add empty cells for days before month starts
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push(null)
    }

    // Add all days in month
    for (let day = 1; day <= daysInMonth; day++) {
      days.push(new Date(year, month, day))
    }

    return days
  }, [currentDate])

  const handleToggleDate = async (date: Date) => {
    const dateStr = date.toISOString().split('T')[0]
    const entry = entriesMap.get(dateStr)
    const isCompleted = entry?.completed ?? false

    setIsUpdating(dateStr)
    try {
      if (habit.trackingType === 'numeric') {
        const input = window.prompt(
          `Log value for ${habit.name} on ${dateStr}`,
          entry?.value != null ? entry.value.toString() : ''
        )
        if (input === null) return
        const trimmedInput = input.trim()
        if (!trimmedInput) return
        const value = Number(trimmedInput)
        if (Number.isNaN(value)) {
          alert('Please enter a valid number.')
          return
        }
        const meetsTarget = habit.targetValue ? value >= habit.targetValue : value > 0

        // Generate deterministic entry ID
        const id = `entry_${habit.id}_${dateStr}`.replace(/-/g, '')
        const timestamp = Date.now()

        const mutateRequest = mutators.habitEntries.upsert({
          id,
          habit_id: habit.id,
          date: dateStr,
          completed: meetsTarget,
          value,
          notes: undefined,
          timestamp,
        })

        await zero.mutate(mutateRequest)
        return
      }

      // Generate deterministic entry ID
      const id = `entry_${habit.id}_${dateStr}`.replace(/-/g, '')
      const timestamp = Date.now()

      const mutateRequest = mutators.habitEntries.upsert({
        id,
        habit_id: habit.id,
        date: dateStr,
        completed: !isCompleted,
        value: undefined,
        notes: undefined,
        timestamp,
      })

      await zero.mutate(mutateRequest)
    } catch (error) {
      console.error('Failed to update habit entry:', error)
    } finally {
      setIsUpdating(null)
    }
  }

  const previousMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  }

  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))
  }

  const monthName = currentDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const today = new Date().toISOString().split('T')[0]

  return (
    <div className="flex flex-col gap-4">
      {/* Month Navigation */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={previousMonth} aria-label="Previous month">
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <h4 className="font-medium">{monthName}</h4>
        <Button variant="ghost" size="sm" onClick={nextMonth} aria-label="Next month">
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-2">
        {/* Day headers */}
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <div key={day} className="text-center text-xs text-muted-foreground p-2">
            {day}
          </div>
        ))}

        {/* Calendar days */}
        {calendar.map((date, index) => {
          if (!date) {
            return <div key={`empty-${currentDate.getMonth()}-${index}`} className="p-2" />
          }

          const dateStr = date.toISOString().split('T')[0]
          const entry = entriesMap.get(dateStr)
          const isCompleted = entry?.completed ?? false
          const entryValue = entry?.value ?? null
          const showValue = habit.trackingType === 'numeric' && entryValue != null
          const isToday = dateStr === today
          const isUpdatingThis = isUpdating === dateStr

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => handleToggleDate(date)}
              disabled={isUpdatingThis}
              className={`
                relative p-2 rounded-md text-sm aspect-square
                flex items-center justify-center
                transition-colors
                ${isToday ? 'ring-2 ring-primary' : ''}
                ${isCompleted ? 'bg-green-500/20 hover:bg-green-500/30' : 'hover:bg-accent'}
                disabled:opacity-50
              `}
              aria-label={`${date.getDate()} - ${isCompleted ? 'Completed' : 'Not completed'}`}
            >
              <span className="absolute top-1 left-1/2 -translate-x-1/2 text-xs">
                {date.getDate()}
              </span>
              <div className="mt-2">
                {showValue ? (
                  <span className="text-[10px] font-medium text-green-600">{entryValue}</span>
                ) : isCompleted ? (
                  <CheckCircle2 className="w-4 h-4 text-green-500" />
                ) : (
                  <Circle className="w-4 h-4 text-muted-foreground/30" />
                )}
              </div>
            </button>
          )
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3 text-green-500" />
          <span>Completed</span>
        </div>
        <div className="flex items-center gap-1">
          <Circle className="w-3 h-3" />
          <span>Not completed</span>
        </div>
      </div>
    </div>
  )
}
