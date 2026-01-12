import { Inbox, Star, Calendar, Layers, Archive, BookCheck, Grid2X2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useMemo } from 'react'
import type { Task } from '@remy/core/types/task'

interface TasksSidebarProps {
  tasks: Task[]
  onNavigate?: () => void
  className?: string
  currentView?: string
  onViewChange?: (view: string) => void
}

export function TasksSidebar({
  tasks,
  onNavigate,
  className,
  currentView,
  onViewChange,
}: TasksSidebarProps) {
  const counts = useMemo(
    () => ({
      inbox: tasks.filter((t) => t.status === 'inbox').length,
      today: tasks.filter(
        (t) => t.status === 'todo' || (t.dueAt && new Date(t.dueAt) <= new Date())
      ).length,
      upcoming: tasks.filter((t) => t.dueAt && new Date(t.dueAt) > new Date()).length,
      anytime: tasks.filter((t) => t.status === 'todo' && !t.dueAt).length,
      someday: tasks.filter((t) => t.status === 'cancelled').length,
      logbook: tasks.filter((t) => t.status === 'done').length,
    }),
    [tasks]
  )

  const navItems = [
    {
      id: 'inbox',
      label: 'Inbox',
      icon: Inbox,
      count: counts.inbox,
      color: 'text-blue-500',
    },
    {
      id: 'today',
      label: 'Today',
      icon: Star,
      count: counts.today,
      color: 'text-yellow-500',
    },
    {
      id: 'upcoming',
      label: 'Upcoming',
      icon: Calendar,
      count: counts.upcoming,
      color: 'text-red-500',
    },
    {
      id: 'anytime',
      label: 'Anytime',
      icon: Layers,
      count: counts.anytime,
      color: 'text-emerald-500',
    },
    {
      id: 'someday',
      label: 'Someday',
      icon: Archive,
      count: counts.someday,
      color: 'text-amber-500',
    },
    {
      id: 'logbook',
      label: 'Logbook',
      icon: BookCheck,
      count: counts.logbook,
      color: 'text-slate-500',
    },
    {
      id: 'matrix',
      label: 'Matrix',
      icon: Grid2X2,
      count: 0,
      color: 'text-purple-500',
    },
  ]

  return (
    <div
      className={cn(
        'w-[200px] shrink-0 border-r border-border/40 bg-card/10 h-full py-4 flex flex-col gap-1',
        className
      )}
    >
      {navItems.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            onViewChange?.(item.id)
            onNavigate?.()
          }}
          className={cn(
            'flex items-center justify-between px-3 py-1.5 mx-2 rounded-md text-sm font-medium text-muted-foreground hover:bg-accent/50 hover:text-accent-foreground transition-colors',
            currentView === item.id && 'bg-accent text-accent-foreground'
          )}
        >
          <div className="flex items-center gap-3">
            <item.icon className={cn('w-4 h-4', item.color)} />
            <span>{item.label}</span>
          </div>
          {item.count > 0 && <span className="text-xs opacity-60">{item.count}</span>}
        </button>
      ))}
    </div>
  )
}
