/**
 * Logbook Route - Shows completed tasks
 */

import { createFileRoute } from '@tanstack/react-router'
import { BookCheck } from 'lucide-react'
import { useMemo } from 'react'
import { TaskList } from '@/components/tasks/TaskList'
import { useTasks } from '@/hooks/use-tasks'

export const Route = createFileRoute('/tasks/logbook')({
  component: LogbookRoute,
})

function LogbookRoute() {
  const allTasks = useTasks()

  const logbookTasks = useMemo(() => {
    return allTasks.filter((t) => t.status === 'done')
  }, [allTasks])

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <BookCheck className="w-6 h-6 text-slate-500" />
          <h1 className="text-2xl font-bold tracking-tight">Logbook</h1>
          <span className="text-sm text-muted-foreground">
            {logbookTasks.length} {logbookTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Task list */}
        <TaskList tasks={logbookTasks} emptyMessage="No completed tasks yet." showCompletedDate />
      </div>
    </div>
  )
}
