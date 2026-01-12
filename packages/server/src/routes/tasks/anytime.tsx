/**
 * Anytime Route - Shows tasks without due dates
 */

import { createFileRoute } from '@tanstack/react-router'
import { Layers } from 'lucide-react'
import { useMemo } from 'react'
import { TaskList } from '@/components/tasks/TaskList'
import { useTasks } from '@/hooks/use-tasks'

export const Route = createFileRoute('/tasks/anytime')({
  component: AnytimeRoute,
})

function AnytimeRoute() {
  const allTasks = useTasks()

  const anytimeTasks = useMemo(() => {
    return allTasks.filter((t) => {
      // Anytime = Todo status but no specific due date
      return t.status === 'todo' && !t.dueAt
    })
  }, [allTasks])

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Layers className="w-6 h-6 text-emerald-500" />
          <h1 className="text-2xl font-bold tracking-tight">Anytime</h1>
          <span className="text-sm text-muted-foreground">
            {anytimeTasks.length} {anytimeTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Task list */}
        <TaskList tasks={anytimeTasks} emptyMessage="No tasks for anytime." />
      </div>
    </div>
  )
}
