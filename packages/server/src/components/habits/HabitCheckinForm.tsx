/**
 * HabitCheckinForm Component
 * Renders habit check-in results from tool calls
 * Shows completed habits in a friendly format within chat
 */

import { Calendar, CheckCircle2 } from 'lucide-react'

interface HabitCheckinResult {
  success: boolean
  entry?: {
    id: string
    habitId: string
    habitName: string
    date: string
    completed: boolean
    value?: number
    notes?: string
  }
  message?: string
  error?: string
}

interface HabitCheckinFormProps {
  result: HabitCheckinResult
}

export function HabitCheckinForm({ result }: HabitCheckinFormProps) {
  if (!result.success || !result.entry) {
    return (
      <div className="my-2 rounded-md border border-red-500/20 bg-red-500/5 p-3">
        <div className="text-sm text-red-600 dark:text-red-400">
          {result.error || 'Failed to check in habit'}
        </div>
      </div>
    )
  }

  const { entry } = result

  return (
    <div className="my-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-4">
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-0.5">
          <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="flex-1 space-y-2">
          <div>
            <h4 className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
              {entry.habitName}
            </h4>
            <p className="text-xs text-emerald-600/80 dark:text-emerald-400/80 flex items-center gap-1 mt-1">
              <Calendar className="size-3" />
              {new Date(entry.date).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </p>
          </div>

          {entry.value !== undefined && entry.value !== null && (
            <div className="text-sm text-emerald-700 dark:text-emerald-300">
              Value: <span className="font-medium">{entry.value}</span>
            </div>
          )}

          {entry.notes && (
            <div className="text-sm text-emerald-700/90 dark:text-emerald-300/90 italic border-l-2 border-emerald-500/30 pl-3">
              "{entry.notes}"
            </div>
          )}

          {result.message && (
            <div className="text-xs text-emerald-600/70 dark:text-emerald-400/70">
              {result.message}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
