/**
 * Today Route - Shows urgent and important tasks
 */

import { createFileRoute } from '@tanstack/react-router'
import { Star } from 'lucide-react'
import { useMemo } from 'react'
import { TaskList } from '@/components/tasks/TaskList'
import { useTasks } from '@/hooks/use-tasks'

export const Route = createFileRoute('/tasks/today')({
  component: TodayRoute,
})

// Helper functions for date checks
function isDueToday(dueAt: Date | null): boolean {
  if (!dueAt) return false
  const due = new Date(dueAt)
  const now = new Date()
  return (
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate()
  )
}

function isOverdue(dueAt: Date | null): boolean {
  if (!dueAt) return false
  const due = new Date(dueAt)
  const now = new Date()
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return dueDay < today
}

function isScheduledForFuture(scheduledAt: Date | null): boolean {
  if (!scheduledAt) return false
  const scheduled = new Date(scheduledAt)
  const now = new Date()
  const scheduledDay = new Date(scheduled.getFullYear(), scheduled.getMonth(), scheduled.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return scheduledDay > today
}

function calculateFocusScore(task: any): number {
  if (isScheduledForFuture(task.scheduledAt)) return -1
  if (task.status === 'done' || task.status === 'cancelled') return -1

  let score = 0
  score += task.priority * 10

  if (task.dueAt) {
    const due = new Date(task.dueAt)
    const now = new Date()
    const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const diffMs = dueDay.getTime() - today.getTime()
    const daysUntilDue = Math.round(diffMs / (1000 * 60 * 60 * 24))

    if (daysUntilDue < 0) {
      score += 40 + Math.min(Math.abs(daysUntilDue) * 5, 20)
    } else if (daysUntilDue === 0) {
      score += 40
    } else if (daysUntilDue <= 3) {
      score += 30 - (daysUntilDue - 1) * 7.5
    } else if (daysUntilDue <= 7) {
      score += 10
    }
  }

  if (task.status === 'in_progress') {
    score += 15
  }

  if (!task.agentActionable) {
    score += 5
  }

  return score
}

function TodayRoute() {
  const allTasks = useTasks()

  const todayTasks = useMemo(() => {
    return allTasks
      .filter((t) => {
        if (t.status === 'done' || t.status === 'cancelled') return false
        if (t.status === 'inbox') return false
        if (isScheduledForFuture(t.scheduledAt)) return false

        const isDueOrOverdue = t.dueAt && (isDueToday(t.dueAt) || isOverdue(t.dueAt))
        const isActive = t.status === 'in_progress'

        return isDueOrOverdue || isActive
      })
      .sort((a, b) => {
        const scoreA = calculateFocusScore(a)
        const scoreB = calculateFocusScore(b)
        return scoreB - scoreA
      })
  }, [allTasks])

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Star className="w-6 h-6 fill-yellow-500 text-yellow-500" />
          <h1 className="text-2xl font-bold tracking-tight">Today</h1>
          <span className="text-sm text-muted-foreground">
            {todayTasks.length} {todayTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Task list */}
        <TaskList
          tasks={todayTasks}
          emptyMessage="No urgent tasks for today. Check your inbox or enjoy the moment!"
        />
      </div>
    </div>
  )
}
