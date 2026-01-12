/**
 * Inbox Route - Shows unprocessed tasks
 */

import { createFileRoute } from '@tanstack/react-router'
import { Inbox } from 'lucide-react'
import { useMemo } from 'react'
import { TaskList } from '@/components/tasks/TaskList'
import { useTasks } from '@/hooks/use-tasks'

export const Route = createFileRoute('/tasks/inbox')({
  component: InboxRoute,
})

function InboxRoute() {
  const allTasks = useTasks()

  const inboxTasks = useMemo(() => {
    return allTasks.filter((t) => t.status === 'inbox')
  }, [allTasks])

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Inbox className="w-6 h-6 text-blue-500" />
          <h1 className="text-2xl font-bold tracking-tight">Inbox</h1>
          <span className="text-sm text-muted-foreground">
            {inboxTasks.length} {inboxTasks.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Task list */}
        <TaskList tasks={inboxTasks} emptyMessage="Inbox is empty." showCreatedDate />
      </div>
    </div>
  )
}
