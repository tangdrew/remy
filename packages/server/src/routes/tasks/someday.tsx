/**
 * Someday Route - Shows backlogged/cancelled tasks
 */

import { createFileRoute } from '@tanstack/react-router'
import { Archive } from 'lucide-react'
import { useMemo } from 'react'
import { TaskList } from '@/components/tasks/TaskList'
import { useTasks } from '@/hooks/use-tasks'

export const Route = createFileRoute('/tasks/someday')({
  component: SomedayRoute,
})

function SomedayRoute() {
  const allTasks = useTasks()

  const somedayTasks = useMemo(() => {
    // Someday = cancelled status (proxy for backlogged/inactive tasks)
    return allTasks.filter((t) => t.status === 'cancelled')
  }, [allTasks])

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Archive className="w-6 h-6 text-amber-500" />
          <h1 className="text-2xl font-bold tracking-tight">Someday</h1>
          <span className="text-sm text-muted-foreground">
            {somedayTasks.length} {somedayTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Task list */}
        <TaskList tasks={somedayTasks} emptyMessage="No tasks in Someday." />
      </div>
    </div>
  )
}
